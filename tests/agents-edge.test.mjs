import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

test('Edge coordina el plan híbrido con consentimiento, telemetría y API simulada', async t => {
  const hook = registerHooks({ resolve(specifier, context, next) {
    if (specifier === 'npm:unpdf@2.2.3') {
      return { url: 'data:text/javascript,export function getDocumentProxy() { throw new Error("No se esperaba leer un PDF"); }', shortCircuit: true };
    }
    return next(specifier === 'npm:@supabase/supabase-js@2.120.0' ? '@supabase/supabase-js' : specifier, context);
  } });
  const { handleAdamChat } = await import('../supabase/functions/adam-chat/handler.ts').finally(() => hook.deregister());
  const api = 'https://supabase-fixture.example';
  const origin = 'http://app-fixture.example';
  const vars = { SUPABASE_URL: api, SUPABASE_ANON_KEY: 'sb_publishable_prueba', SUPABASE_SECRET_KEY: 'sb_secret_prueba', ADAM_APP_ORIGIN: origin };
  const previousDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: name => vars[name] } };
  t.after(() => { if (previousDeno === undefined) delete globalThis.Deno; else globalThis.Deno = previousDeno; });
  const owner = crypto.randomUUID();
  const otherOwner = crypto.randomUUID();
  const course = crypto.randomUUID();
  const thread = crypto.randomUUID();
  const token = 'token-prueba';
  const otherToken = 'token-otra-cuenta';
  const messages = new Map();
  const finished = [];
  const reads = [];
  const inference = [];
  let allow = false;
  let hasExam = false;
  let previousReply = null;
  const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const ask = async (content, extra) => {
    const messageId = crypto.randomUUID();
    messages.set(messageId, { thread_id: thread, content, created_at: new Date().toISOString() });
    return handleAdamChat(new Request(`${origin}/functions/v1/adam-chat`, { method: 'POST',
      headers: { Origin: origin, Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messageId, courseId: course, stream: true, ...extra }),
    }), true);
  };

  t.mock.method(globalThis, 'fetch', async (resource, init) => {
    const url = new URL(resource instanceof Request ? resource.url : resource);
    const body = init?.body ? JSON.parse(init.body) : null;
    if (url.origin === 'https://provider-fixture.example') {
      const [instruction, context] = body.messages;
      inference.push(instruction.content);
      assert.doesNotMatch(context.content, new RegExp(`${owner}|${course}|Cálculo|@urp`));
      const choice = instruction.content.includes('explicador') ? { items: [{ course: 1, focus: 'recovery' }] }
        : { assignments: [{ course: 1, activity: 'recall' }] };
      return Response.json({ choices: [{ message: { content: JSON.stringify(choice) } }], usage: { total_tokens: 15 } });
    }
    assert.equal(url.origin, api);
    const path = url.pathname.split('/').at(-1);
    const method = init?.method || 'GET';
    const headers = new Headers(init?.headers);
    const rows = value => Response.json(value ? [value] : []);
    const jwt = headers.get('authorization');
    if (url.pathname === '/auth/v1/user') {
      const account = jwt === `Bearer ${token}` ? owner : jwt === `Bearer ${otherToken}` ? otherOwner : null;
      if (!account) return Response.json({ code: 'bad_jwt', msg: 'JWT inválido' }, { status: 401 });
      return Response.json({ id: account, email: 'prueba@urp.edu.pe', email_confirmed_at: new Date().toISOString() });
    }
    if (path === 'adam_claim_ai') {
      assert.equal(body.account, owner);
      return Response.json('claimed');
    }
    if (path === 'adam_finish_chat' || path === 'adam_finish_agent_chat') {
      assert.equal(body.account, owner);
      finished.push(body);
      previousReply = { role: 'assistant', content: body.assistant_text, agent_execution: body.execution };
      return Response.json(true);
    }
    if (path === 'adam_chat_outcomes') {
      assert.deepEqual(body.course_ids, [course]);
      return rows({ course_id: course, course_name: 'Cálculo', goal: 11, weight: 60, contribution: 4.8 });
    }
    assert.equal(url.searchParams.get('user_id'), `eq.${jwt === `Bearer ${otherToken}` ? otherOwner : owner}`);
    if (jwt === `Bearer ${otherToken}`) return rows(null);
    if (path === 'adam_messages') {
      if (method === 'PATCH') return rows({ id: url.searchParams.get('id').slice(3) });
      const selector = url.searchParams.get('id');
      return rows(selector ? messages.get(selector.slice(3)) : previousReply);
    }
    if (path === 'adam_preferences') return rows({ chat_academic: allow });
    reads.push(path);
    if (path === 'adam_courses') return rows({ id: course, name: 'Cálculo', units: [] });
    if (path === 'adam_events' && url.searchParams.get('select') === 'date,time') return rows({ date, time: '18:00:00' });
    if (path === 'adam_events' && hasExam) return rows({ course_id: course, title: 'Examen QA', date, time: '20:00:00' });
    return rows(null);
  });

  const caps = await handleAdamChat(new Request(`${origin}/functions/v1/adam-chat`, { headers: { Origin: origin } }), true);
  assert.deepEqual(await caps.json().then(({ available, academicAgents }) => ({ available, academicAgents })),
    { available: false, academicAgents: true });
  const unauthorized = await handleAdamChat(new Request(`${origin}/functions/v1/adam-chat`, { method: 'POST', headers: { Origin: origin } }), true);
  assert.equal(unauthorized.status, 401);
  const ownMessage = crypto.randomUUID();
  messages.set(ownMessage, { thread_id: thread, content: 'Diagnóstico privado', created_at: new Date().toISOString() });
  const incoming = bearer => handleAdamChat(new Request(`${origin}/functions/v1/adam-chat`, { method: 'POST',
    headers: { Origin: origin, Authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messageId: ownMessage, user_id: owner }),
  }), true);
  assert.equal((await incoming('token-inválido')).status, 403);
  assert.equal((await incoming(otherToken)).status, 404);
  assert.equal(finished.length, 0);
  assert.equal(inference.length, 0);
  const prompt = 'Analiza mis calificaciones y organiza un horario de estudio.';
  assert.equal((await ask(prompt, { shareAcademic: true, user_id: crypto.randomUUID() })).status, 200);
  assert.equal(reads.length, 0);
  assert.match(finished.at(-1).assistant_text, /habilita el contexto académico/);

  allow = true;
  assert.equal((await ask(prompt)).status, 200);
  assert.equal(finished.at(-1).execution.status, 'needs_input');
  assert.equal(finished.at(-1).proposed, null);
  assert.equal((await ask('Los lunes por la tarde')).status, 200);
  assert.equal(finished.at(-1).execution.status, 'needs_input');
  const followup = await ask(`${date} 18:00–21:00`);
  assert.equal(followup.status, 200);
  const response = finished.at(-1);
  assert.equal(response.private_context, true);
  assert.deepEqual(response.proposed.study_schedule, [{ date, start: '19:00', end: '19:45' }]);
  assert.deepEqual(response.proposed.actions.map(action => action.entity), ['event', 'task']);
  assert.equal(response.execution.steps.length, 6);
  assert.equal(response.execution.tokens, 0);

  vars.ADAM_AI_PROVIDER = 'compatible';
  vars.ADAM_AI_MODEL = 'planificador-fixture';
  vars.ADAM_AI_BASE_URL = 'https://provider-fixture.example/v1';
  assert.equal((await ask(`${prompt} ${date} 18:00–21:00`)).status, 200);
  assert.equal(inference.length, 0, 'El permiso de servidor se respeta incluso si hay proveedor');
  vars.ADAM_AI_PRIVATE_INPUT = 'true';
  assert.equal((await ask(`${prompt} ${date} 18:00–21:00`)).status, 200);
  assert.equal(inference.length, 1);
  assert.match(inference[0], /orientador/);
  assert.equal(finished.at(-1).execution.tokens, 15);
  hasExam = true;
  assert.equal((await ask(`${prompt} ${date} 18:00–21:00`)).status, 200);
  assert.equal(inference.length, 3);
  const hybrid = finished.at(-1);
  assert.equal(hybrid.execution.model, 'planificador-fixture');
  assert.equal(hybrid.execution.tokens, 30);
  assert.equal(hybrid.execution.steps.filter(step => step.modelAttempts?.length).length, 2);
  assert.equal(hybrid.proposed.actions[1].data.title, 'Practicar recuperación de conceptos · Cálculo');
});
