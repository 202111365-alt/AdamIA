import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { allowOrigin, isUrp, json, supabaseServerKey, validId } from '../_shared/http.ts';
import { academicContext, conversationContext, limaDate, read, studentMemory } from './context.ts';
import { boundedJson, InvalidInput, modelResult, validateAttachment } from './input.ts';
import { generate, modelAvailable, ProviderError, resolveProvider } from './provider.ts';
import { chatInstruction, studentTurn } from './instructions.ts';
import { localPdf } from './pdf.ts';
import { coreInstruction, coreSchema, groundCorePlan, parseCorePlan, prepareCore } from './core.ts';

function publicKey() {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
    if (typeof keys.default === 'string') return keys.default;
  } catch { /* Legacy environment uses the anonymous key below. */ }
  return Deno.env.get('SUPABASE_ANON_KEY');
}

export async function handleAdamChat(request: Request, local = false) {
  const cors = allowOrigin(request, 'GET, POST, OPTIONS');
  if (!cors) return json({ error: 'Origen no autorizado.' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const provider = resolveProvider(name => Deno.env.get(name));
  const vision = local && Deno.env.get('ADAM_AI_VISION_BASE_URL') ? resolveProvider(name => {
    const settings: Record<string, string> = { ADAM_AI_PROVIDER: 'compatible', ADAM_AI_ALLOW_LOCALHOST: 'true', ADAM_AI_IMAGES: 'true' };
    if (name === 'ADAM_AI_BASE_URL') return Deno.env.get('ADAM_AI_VISION_BASE_URL');
    if (name === 'ADAM_AI_MODEL') return Deno.env.get('ADAM_AI_VISION_MODEL');
    if (name === 'ADAM_AI_API_KEY') return Deno.env.get('ADAM_AI_API_KEY');
    return settings[name];
  }) : null;
  const url = Deno.env.get('SUPABASE_URL');
  const adminKey = supabaseServerKey();
  const anonKey = publicKey();
  const configured = Boolean(url && adminKey && anonKey && provider);
  const available = configured && (!local || request.method !== 'GET' || await modelAvailable(provider));
  const privateInput = available && Deno.env.get('ADAM_AI_PRIVATE_INPUT') === 'true';
  const images = privateInput && (vision ? request.method !== 'GET' || await modelAvailable(vision) : provider?.images === true);
  const media = { pdf: privateInput, pdfTextOnly: privateInput && provider?.kind !== 'gemini', images };
  if (request.method === 'GET') {
    const localStatus = local ? !adminKey ? 'credentials' : available ? 'ready' : 'model' : undefined;
    return json({ available, privateInput, coreActions: local && privateInput, studyMemory: Boolean(url && anonKey), localStatus, ...media }, 200, cors);
  }
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors);

  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return json({ error: 'Sesión requerida.' }, 401, cors);
  if (!url || !adminKey || !anonKey || !provider) return json({ error: 'Proveedor de IA sin configurar. El historial permanece disponible.' }, 503, cors);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, adminKey, options);
  const db = createClient(url, anonKey, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } });

  try {
    const { data: { user }, error: unauthorized } = await db.auth.getUser(token);
    if (unauthorized && (unauthorized.name === 'AuthRetryableFetchError' || unauthorized.status === 0 || (unauthorized.status ?? 0) >= 500)) {
      return json({ error: 'No se pudo verificar la sesión con Supabase. Revisa la conexión e inténtalo de nuevo.' }, 502, cors);
    }
    if (unauthorized || !user?.email_confirmed_at || !isUrp(user.email) || (user.banned_until && Date.parse(user.banned_until) > Date.now())) {
      return json({ error: 'Sesión institucional requerida.' }, 403, cors);
    }
    const payload = await boundedJson(request);
    const { messageId, courseId } = payload;
    if (!validId(messageId)) return json({ error: 'Mensaje inválido.' }, 400, cors);
    const academic = payload.shareAcademic === true;
    const memory = payload.shareMemory === true;
    const shareStudyMemory = payload.shareStudyMemory === true;
    const selectedCourse = validId(courseId) ? courseId : undefined;
    if (academic && courseId != null && !selectedCourse) return json({ error: 'Curso inválido.' }, 400, cors);
    const core = local && payload.coreActions === true;
    const allowProposals = !core && academic && payload.allowProposals === true;
    if ((academic || memory || shareStudyMemory || core) && !privateInput) return json({ error: 'El proveedor actual no está autorizado para recibir contexto privado.' }, 403, cors);
    const attachment = validateAttachment(payload.attachment, media.pdf, media.images);
    if (core && attachment) return json({ error: 'Envía la instrucción de acción por texto, en una consulta independiente del adjunto.' }, 400, cors);
    const privateContext = academic || memory || shareStudyMemory || core || Boolean(attachment);
    const { data: source, error: sourceError } = await db.from('adam_messages').select('thread_id,created_at,content')
      .eq('id', messageId).eq('user_id', user.id).eq('role', 'user').maybeSingle();
    if (sourceError) return json({ error: 'No se pudo consultar el mensaje.' }, 502, cors);
    if (!source) return json({ error: 'Mensaje no disponible.' }, 404, cors);

    const claim = await read<string>(admin.rpc('adam_claim_ai', { account: user.id, request_message: messageId }));
    if (claim === 'rate_limited') return json({ error: 'Alcanzaste el límite de consultas. Vuelve a intentarlo más tarde.' }, 429, cors);
    if (claim !== 'claimed') return json({ error: 'La consulta se está procesando o ya tiene respuesta.' }, 409, cors);
    if (privateContext) {
      const marked = await read(admin.from('adam_messages').update({ ai_private: true }).eq('id', messageId)
        .eq('user_id', user.id).select('id').maybeSingle());
      if (!marked) return json({ error: 'Mensaje no disponible.' }, 404, cors);
    }
    const finish = async (answer: string, proposal: unknown) => {
      const saved = await read<boolean>(admin.rpc('adam_finish_chat', { account: user.id, request_message: messageId,
        assistant_text: answer, private_context: privateContext, proposed: proposal }));
      return saved ? json({ saved: true }, 200, cors) : json({ error: 'No se pudo guardar la respuesta.' }, 502, cors);
    };
    if (core) {
      const followUp = /\b(?:ese|esa|este|esta|dicho|dicha|mismo|misma|anterior|ultimo|ultima)\b|\b(?:completal[ao]|borral[ao]|eliminal[ao]|cambial[ao]|hazlo)\b|^(?:y\s+)?(?:cambia|actualiza|modifica)\s+su\b/i
        .test(source.content.normalize('NFD').replace(/\p{Diacritic}/gu, ''));
      const [context, confirmed] = followUp ? await Promise.all([
        conversationContext(db, user.id, source, true, false),
        read<{ payload: { actions: { entity: string; id: string; summary: string }[] } }[]>(db.from('adam_chat_proposals')
          .select('payload').eq('user_id', user.id).eq('thread_id', source.thread_id).eq('kind', 'core.batch')
          .eq('status', 'applied').order('created_at', { ascending: false }).limit(2)),
      ]) : [{ turns: [] }, []];
      const references = confirmed.flatMap(row => row.payload.actions).map(action => ({
        entity: action.entity, id: action.id, reference: action.summary.split(' · ')[0].slice(0, 240),
      }));
      const recent = context.turns.filter(turn => turn.role === 'user').slice(-2).map(turn => turn.content.slice(0, 200));
      const output = await generate(provider, coreInstruction, [{
        role: 'user', content: [
          `Fecha de Lima: ${limaDate()}`,
          references.length ? `Cambios confirmados, solo como referencia: ${JSON.stringify(references)}` : '',
          recent.length ? `Peticiones anteriores, solo como referencia: ${JSON.stringify(recent)}` : '',
          `Interpreta únicamente la instrucción actual: ${source.content}`,
        ].filter(Boolean).join('\n'),
      }], undefined, 75_000, provider.kind === 'compatible' ? coreSchema : true);
      const interpreted = parseCorePlan(output);
      const actions = groundCorePlan(interpreted.actions, source.content);
      if (!actions.length) return await finish(interpreted.question || 'Indica la acción y el registro que quieres consultar o cambiar.', null);
      const prepared = await prepareCore(db, user.id, actions, selectedCourse);
      return await finish(prepared.answer || 'Indica qué necesitas hacer con el registro.', prepared.proposal);
    }
    const [history, context, studyContext, document] = await Promise.all([
      conversationContext(db, user.id, source, memory, memory),
      academic ? academicContext(db, user.id, selectedCourse, source.content) : null,
      shareStudyMemory ? studentMemory(db, user.id, local) : null,
      localPdf(provider, attachment),
    ]);
    const evidence = { fechaLocal: limaDate(), academico: context?.facts || null, memoriaAutorizada: history.memory,
      preferenciasDeEstudio: studyContext, ...(document && { documento: document }), cambiosAutorizados: allowProposals };
    const focusedMemory = local && !academic && !memory && Boolean(studyContext) && !attachment;
    const inference = vision && attachment?.mimeType.startsWith('image/') ? vision : provider;
    const output = await generate(inference, chatInstruction(academic, allowProposals, focusedMemory), [...history.turns, {
      role: 'user', content: studentTurn(evidence, source.content, focusedMemory),
    }], document ? undefined : attachment, undefined, academic);
    const { answer, proposal } = modelResult(output, context?.courses || [], context?.grades || [], allowProposals);
    if (!answer) return json({ error: 'El modelo no entregó una respuesta utilizable. Tu consulta sigue guardada.' }, 502, cors);
    return await finish(answer, proposal);
  } catch (error) {
    if (error instanceof InvalidInput) return json({ error: error.message }, 400, cors);
    if (error instanceof ProviderError && error.status === 429) return json({ error: 'El proveedor alcanzó su límite de consumo. Tu consulta sigue guardada.' }, 429, cors);
    if (local && (error instanceof ProviderError || error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError'))) {
      return json({ error: 'El modelo local no respondió a tiempo o rechazó la consulta. Revisa su terminal y vuelve a intentarlo.' }, 502, cors);
    }
    return json({ error: 'Tu consulta sigue guardada. El asistente no pudo responder en este momento.' }, 502, cors);
  }
}
