import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { allowOrigin, isUrp, json, supabaseServerKey, validId } from '../_shared/http.ts';

interface InputMessage { role: 'user' | 'assistant'; content: string }
interface ProviderChunk { type?: string; text?: string }
interface ProviderResponse { output?: { type?: string; content?: ProviderChunk[] }[] }

async function answer(history: InputMessage[], key: string, model: string) {
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    signal: AbortSignal.timeout(22_000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      instructions: 'Eres un asistente académico en español. Ayuda a estudiar con pasos concretos. No afirmes tener acceso a notas, cursos o datos institucionales.',
      input: history,
      max_output_tokens: 700,
      store: false,
    }),
  });
  if (!response.ok) throw new Error('El proveedor no respondió.');
  const output = await response.json() as ProviderResponse;
  return output.output?.flatMap(item => item.content || [])
    .filter(part => part.type === 'output_text' && typeof part.text === 'string')
    .map(part => part.text).join('\n').trim().slice(0, 12000) || '';
}

Deno.serve(async request => {
  const cors = allowOrigin(request);
  if (!cors) return json({ error: 'Origen no autorizado.' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors);

  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return json({ error: 'Sesión requerida.' }, 401, cors);
  const url = Deno.env.get('SUPABASE_URL');
  const adminKey = supabaseServerKey();
  const model = Deno.env.get('ADAM_AI_MODEL');
  const providerKey = Deno.env.get('ADAM_AI_API_KEY');
  if (!url || !adminKey || !model || !providerKey) return json({ error: 'Proveedor sin configurar.' }, 503, cors);
  const db = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    const { data: { user }, error: unauthorized } = await db.auth.getUser(token);
    if (unauthorized || !user?.email_confirmed_at || !isUrp(user.email) || (user.banned_until && Date.parse(user.banned_until) > Date.now())) {
      return json({ error: 'Sesión institucional requerida.' }, 403, cors);
    }
    const { messageId } = await request.json();
    if (!validId(messageId)) return json({ error: 'Mensaje inválido.' }, 400, cors);
    const { data: claim, error: claimError } = await db.rpc('adam_claim_ai', { account: user.id, request_message: messageId });
    if (claimError) return json({ error: 'No se pudo iniciar la solicitud.' }, 502, cors);
    if (claim === 'rate_limited') return json({ error: 'Espera un minuto para volver a solicitar una respuesta.' }, 429, cors);
    if (claim !== 'claimed') return json({ error: 'El mensaje no está disponible para responder.' }, 409, cors);
    const { data: source, error: sourceError } = await db.from('adam_messages').select('thread_id,created_at,content')
      .eq('id', messageId).eq('user_id', user.id).eq('role', 'user').single();
    if (sourceError || !source) return json({ error: 'Mensaje no disponible.' }, 404, cors);
    const { data: rows, error: historyError } = await db.from('adam_messages').select('role,content')
      .eq('thread_id', source.thread_id).eq('user_id', user.id).lt('created_at', source.created_at)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(8);
    if (historyError) return json({ error: 'No se pudo cargar la conversación.' }, 502, cors);
    const history = (rows || []).reverse().map(row => ({ role: row.role as InputMessage['role'], content: row.content.slice(0, 1800) }));
    history.push({ role: 'user', content: source.content.slice(0, 12000) });
    const content = await answer(history, providerKey, model);
    if (!content) return json({ error: 'El proveedor no entregó una respuesta de texto.' }, 502, cors);
    const { data: saved, error: saveError } = await db.rpc('adam_finish_ai', { account: user.id, request_message: messageId, assistant_text: content });
    if (saveError || !saved) return json({ error: 'No se pudo guardar la respuesta.' }, 502, cors);
    return json({ saved: true }, 200, cors);
  } catch {
    return json({ error: 'Tu pregunta está guardada. El proveedor no respondió.' }, 502, cors);
  }
});
