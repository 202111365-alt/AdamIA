// Opt-in test with synthetic data and the existing OpenAI-compatible loopback server.
import assert from 'node:assert/strict';
import { createAgentModel } from '../supabase/functions/adam-chat/agent-inference.ts';
import { coordinateAcademicAgents } from '../supabase/functions/adam-chat/agent-orchestrator.ts';
import { summarizeOutcome } from '../supabase/functions/adam-chat/context.ts';
import { modelAvailable, resolveProvider } from '../supabase/functions/adam-chat/provider.ts';

const base = new URL(process.env.ADAM_AI_BASE_URL || 'http://127.0.0.1:11515/v1');
assert.ok(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)
  && base.pathname === '/v1' && !base.username && !base.password && !base.search && !base.hash,
'Configura un proveedor local en una dirección de bucle local terminada en /v1.');
const provider = resolveProvider(name => ({ ADAM_AI_PROVIDER: 'compatible', ADAM_AI_ALLOW_LOCALHOST: 'true',
  ADAM_AI_BASE_URL: base.href, ADAM_AI_MODEL: process.env.ADAM_AI_MODEL || 'gemma-4-e2b',
  ADAM_AI_API_KEY: process.env.ADAM_AI_API_KEY })[name]);
assert.ok(provider && await modelAvailable(provider), 'Inicia el servidor de inferencia local con el alias configurado.');

const id = '8a13f0a0-3234-44bc-9e7c-4763401b66ca';
const snapshot = { fechaLocal: '2026-12-03', cursoSeleccionado: null, cursos: [{ id, nombre: 'Cálculo sintético' }],
  tareasPendientes: [], proximosExamenes: [{ course_id: id, title: 'Examen sintético', date: '2026-12-08', time: '12:00:00' }],
  evaluacionesRecientes: [], cursosOmitidosDelContexto: 0,
  calculosVerificados: [summarizeOutcome({ course_id: id, course_name: 'Cálculo sintético', goal: 11, weight: 60, contribution: 4.8 })] };
const result = await coordinateAcademicAgents({ mode: 'plan', question: 'lunes 18:00–20:00' }, {
  model: createAgentModel([provider]), data: { async snapshot() { return snapshot; }, async calendar() { return []; } },
  async prepare(intents) { return { answer: '', proposal: { kind: 'core.batch', actions: intents } }; },
});
const verified = result.trace.steps.filter(step => step.modelAttempts?.length);
console.log(JSON.stringify({ model: result.trace.model, tokens: result.trace.tokens,
  steps: verified.map(step => ({ agent: step.agent, attempts: step.modelAttempts })) }, null, 2));
assert.deepEqual(verified.map(step => step.agent), ['explainer', 'advisor']);
assert.ok(verified.every(step => step.modelAttempts.at(-1).status === 'completed'), 'Algún agente no produjo una decisión válida.');
assert.match(result.answer, /8\/20 con 60 % evaluado/);
assert.match(result.answer, /15\.5\/20/);
assert.equal(result.proposal?.study_schedule[0]?.start, '18:00');
assert.equal(result.proposal?.actions.length, 2);
