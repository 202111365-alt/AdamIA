import assert from 'node:assert/strict';
import test from 'node:test';
import { chatEvents } from '../src/academic/chat-events.ts';
import { progressiveResponse } from '../supabase/functions/adam-chat/progress.ts';
import { extractRelevant, rankRelevant } from '../supabase/functions/adam-chat/relevance.ts';
import { generateRouted, hostedModels, modelCandidates, modelTier } from '../supabase/functions/adam-chat/routing.ts';

const env = values => key => values[key];
const qwen = { kind: 'compatible', model: 'qwen-1.5b', url: 'http://127.0.0.1:11515/v1/chat/completions', images: false };
const groq = hostedModels(env({ ADAM_AI_ROUTE_PROVIDER: 'groq', ADAM_AI_GROQ_API_KEY: 'credencial-ficticia' }));
const turns = [{ role: 'user', content: 'Explica la recurrencia.' }];
const events = (...lines) => new Response(lines.map(line => `data: ${line}\r\n\r\n`).join(''), {
  headers: { 'content-type': 'text/event-stream' },
});

test('selecciona el modelo por dificultad y conserva el límite de privacidad', () => {
  assert.equal(modelTier({ text: '¿Qué es un examen parcial?' }), 'fast');
  assert.equal(modelTier({ text: 'Demuestra la convergencia del algoritmo.' }), 'deep');
  assert.equal(modelTier({ text: 'Resuelve mi ejercicio sobre relaciones de equivalencia.' }), 'deep');
  assert.equal(modelTier({ text: 'Crea un curso y agrega una tarea.', actions: true }), 'deep');
  assert.equal(modelTier({ text: 'Compara el contenido.', files: 2 }), 'deep');
  assert.equal(modelCandidates(qwen, groq, { text: 'Hola' })[0].model, 'openai/gpt-oss-20b');
  assert.equal(modelCandidates(qwen, groq, { text: 'Calcula esta integral' })[0].model, 'openai/gpt-oss-120b');
  assert.deepEqual(modelCandidates(qwen, groq, { text: 'Mis notas', privateInput: true }), [qwen]);
  const gemini = { kind: 'gemini', model: 'gemini-fixture', url: 'https://gemini.example/model', images: true };
  assert.deepEqual(modelCandidates(gemini, groq, { text: 'Hola', preferGemini: true }).map(candidate => candidate.kind), ['gemini', 'groq']);
  assert.deepEqual(modelCandidates(gemini, groq, { text: 'Resuelve este ejercicio', privateInput: true, preferGemini: true }),
    [{ ...gemini, maxTokens: 3200 }]);
  assert.deepEqual(modelCandidates(null, groq, { text: 'Mi PDF', privateInput: true, files: 1 }), []);
  assert.deepEqual(modelCandidates(null, groq, { text: 'Resuelve este ejercicio' }).map(item => item.model),
    ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
  assert.deepEqual(modelCandidates(qwen, groq, { text: 'Mira', images: true }), []);
  const cloudflare = hostedModels(env({
    ADAM_AI_ROUTE_PROVIDER: 'cloudflare', ADAM_AI_CLOUDFLARE_API_TOKEN: 'prueba',
    ADAM_AI_CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), ADAM_AI_CLOUD_PRIVATE_INPUT: 'true',
  }));
  assert.equal(modelCandidates(null, cloudflare, { text: 'Analiza un PDF', privateInput: true, files: 1 })[0].model, '@cf/openai/gpt-oss-120b');
  assert.equal(hostedModels(env({ ADAM_AI_ROUTE_PROVIDER: 'groq' })), null);
});

test('transmite solo contenido final y recurre a un modelo compatible antes del primer fragmento', async () => {
  const seen = [];
  const sent = [];
  const answer = await generateRouted([groq.deep, qwen], 'Explica brevemente.', turns, undefined, 1000, false, {
    onDelta: value => seen.push(value),
    send: async (url, init) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return sent.length === 1 ? new Response(null, { status: 429 })
        : events(JSON.stringify({ choices: [{ delta: { reasoning_content: 'oculto' } }] }),
          JSON.stringify({ choices: [{ delta: { content: 'Álgebra' } }] }),
          JSON.stringify({ choices: [{ delta: { content: ' lineal' } }] }), '[DONE]');
    },
  });
  assert.equal(answer, 'Álgebra lineal');
  assert.deepEqual(seen, ['Álgebra', ' lineal']);
  assert.equal(sent[0].body.reasoning_effort, 'medium');
  assert.equal(sent[0].body.include_reasoning, false);
  assert.equal(sent[0].body.tools, undefined);
  assert.equal(sent[0].body.max_completion_tokens, 3200);
  assert.equal(sent[1].url, qwen.url);
});

test('no cambia de modelo luego de mostrar texto o persistir un fragmento incompleto', async () => {
  let calls = 0;
  await assert.rejects(generateRouted([groq.fast, qwen], 'Prueba.', turns, undefined, 1000, false, {
    onDelta: () => {},
    send: async () => {
      calls++;
      return events(JSON.stringify({ choices: [{ delta: { content: 'Inicio' } }] }));
    },
  }));
  assert.equal(calls, 1);
});

test('registra un cuerpo ilegible y prueba el proveedor alternativo antes de responder', async () => {
  const attempts = [];
  let calls = 0;
  const answer = await generateRouted([groq.fast, qwen], 'Devuelve JSON.', turns, undefined, 1000, true, {
    onAttempt: attempt => attempts.push(attempt),
    send: async () => ++calls === 1 ? new Response('{') : Response.json({
      choices: [{ message: { content: '{"resultado":true}' } }], usage: { total_tokens: 25 },
    }),
  });
  assert.equal(answer, '{"resultado":true}');
  assert.deepEqual(attempts.map(({ status, issue, tokens }) => [status, issue, tokens]), [
    ['failed', 'invalid_output', null], ['completed', undefined, 25],
  ]);
});

test('descarta una salida truncada y muestra solamente la respuesta completa del proveedor alternativo', async () => {
  const visible = [];
  const attempts = [];
  const answer = await generateRouted([groq.fast, qwen], 'Explica.', turns, undefined, 1000, false, {
    onDelta: part => visible.push(part), onAttempt: attempt => attempts.push(attempt), accept: value => value.endsWith('.'),
    send: async url => url === groq.fast.url
      ? events(JSON.stringify({ choices: [{ delta: { content: 'Borrador incompleto' } }] }),
        JSON.stringify({ choices: [{ finish_reason: 'length' }] }), '[DONE]')
      : events(JSON.stringify({ model: 'qwen-verificado', choices: [{ delta: { content: 'Respuesta completa.' } }] }),
        JSON.stringify({ usage: { total_tokens: 42 }, choices: [{ finish_reason: 'stop' }] }), '[DONE]'),
  });
  assert.equal(answer, 'Respuesta completa.');
  assert.deepEqual(visible, ['Respuesta completa.']);
  assert.deepEqual(attempts.map(({ model, status, issue, tokens }) => [model, status, issue, tokens]), [
    [groq.fast.model, 'failed', 'invalid_output', null], ['qwen-verificado', 'completed', undefined, 42],
  ]);
});

test('emite el guardado después de los fragmentos y conserva el orden en SSE', async () => {
  const received = [];
  const response = progressiveResponse(async emit => {
    emit('uno');
    emit(' dos');
    return Response.json({ saved: true });
  }, () => Response.json({ error: 'Falló' }, { status: 502 }), {});
  for await (const event of chatEvents(response.body)) received.push(JSON.parse(event));
  assert.deepEqual(received, [{ delta: 'uno' }, { delta: ' dos' }, { saved: true, status: 200 }]);
});

test('recupera recuerdos y extractos por relevancia con un presupuesto acotado', () => {
  const items = ['El horario de Cálculo es el martes.', 'La biblioteca de Física contiene ejercicios de cinemática.', 'Las sesiones de química duran treinta minutos.'];
  assert.equal(rankRelevant(items, 'cual era mi lista de fisica y cinematica', text => text)[0], items[1]);
  const excerpt = extractRelevant(items, 'física y cinemática', 65, text => text);
  assert.deepEqual(excerpt.pieces.map(piece => piece.index), [1]);
  assert.equal(excerpt.partial, true);
});
