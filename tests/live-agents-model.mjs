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

const calculus = { id: '8a13f0a0-3234-44bc-9e7c-4763401b66ca', nombre: 'Cálculo sintético' };
const history = { id: '61aed8c3-18dc-4307-9528-aaced20757e7', nombre: 'Historia sintética' };
const exam = { course_id: calculus.id, title: 'Examen sintético', date: '2026-12-08', time: '12:00:00' };
const grade = (weight, contribution) => summarizeOutcome({ course_id: calculus.id, course_name: calculus.nombre, goal: 11, weight, contribution });
const partial = { fechaLocal: '2026-12-03', cursoSeleccionado: null, cursos: [calculus], tareasPendientes: [], proximosExamenes: [exam],
  evaluacionesRecientes: [], cursosOmitidosDelContexto: 0, calculosVerificados: [grade(60, 4.8)] };
const monday = 'lunes 18:00–20:00';
const mondayAndWednesday = `${monday}; miércoles 15:00–16:00`;
const cases = [
  {
    id: 'parcial-con-examen', snapshot: partial, question: monday, calendar: [],
    evidence: [/8\/20 con 60 % evaluado/, /15\.5\/20/, /Examen sintético/],
    schedule: [{ date: '2026-12-07', start: '18:00', end: '18:45' }], priority: calculus.id,
  },
  {
    id: 'cero-y-curso-sin-notas',
    snapshot: { ...partial, cursos: [calculus, history], calculosVerificados: [grade(50, 0)], tareasPendientes: [
      { course_id: history.id, title: 'Ensayo sintético', due: '2026-12-09', priority: 'Alta', status: 'Pendiente' },
    ] },
    question: mondayAndWednesday, calendar: [],
    evidence: [/Cálculo sintético · 0\/20/, /22\/20/, /Historia sintética · sin notas registradas/, /Ensayo sintético/],
    schedule: [{ date: '2026-12-07', start: '18:00', end: '18:45' }, { date: '2026-12-09', start: '15:00', end: '15:45' }], priority: calculus.id,
  },
  {
    id: 'conflicto-de-calendario', snapshot: partial, question: mondayAndWednesday,
    calendar: [{ date: '2026-12-07', time: '18:00:00' }, { date: '2026-12-09', time: '15:00:00' }],
    evidence: [/8\/20 con 60 % evaluado/, /19:00–19:45/],
    schedule: [{ date: '2026-12-07', start: '19:00', end: '19:45' }], priority: calculus.id,
  },
  {
    id: 'disponibilidad-ambigua', snapshot: partial, question: 'El lunes por la tarde', calendar: [],
    evidence: [/8\/20 con 60 % evaluado/, /¿Qué días y horas tienes disponibles/], schedule: [],
  },
];

const repetitions = 3;
const model = createAgentModel([provider]);
const results = [];
let hasFailure = false;
for (const scenario of cases) {
  const runs = [];
  const variants = [];
  for (let repetition = 1; repetition <= repetitions; repetition++) {
    let preparations = 0;
    const result = await coordinateAcademicAgents({ mode: 'plan', question: scenario.question }, {
      model, data: { async snapshot() { return scenario.snapshot; }, async calendar() { return scenario.calendar; } },
      async prepare(intents) { preparations++; return { answer: '', proposal: { kind: 'core.batch', actions: intents } }; },
    });
    const actions = result.proposal?.actions ?? [];
    const schedule = result.proposal?.study_schedule ?? [];
    const steps = result.trace.steps.filter(step => step.modelAttempts?.length)
      .map(step => ({ agent: step.agent, attempts: step.modelAttempts }));
    const planned = scenario.schedule.length > 0;
    const checks = [];
    const verify = (label, check) => {
      try { check(); checks.push({ label, passed: true }); }
      catch { checks.push({ label, passed: false }); hasFailure = true; }
    };
    verify('Decisiones válidas de los subagentes esperados', () => {
      assert.deepEqual(steps.map(step => step.agent), planned ? ['explainer', 'advisor'] : ['explainer']);
      assert.ok(steps.every(step => step.attempts.length === 1 && step.attempts[0].status === 'completed'));
    });
    verify('Cifras y hechos académicos de referencia', () => {
      for (const fact of scenario.evidence) assert.match(result.answer, fact);
    });
    verify('Disponibilidad y conflictos respetados', () => {
      assert.deepEqual(schedule, scenario.schedule);
      assert.equal(result.trace.status, planned ? 'completed' : 'needs_input');
    });
    verify('Solo una propuesta de estudio y repaso cuando corresponde', () => {
      assert.equal(preparations, Number(planned));
      assert.equal(actions.length, scenario.schedule.length * 2);
      for (const [index, slot] of scenario.schedule.entries()) {
        const [event, task] = actions.slice(index * 2, index * 2 + 2);
        assert.equal(event.entity, 'event');
        assert.equal(task.entity, 'task');
        assert.equal(event.operation, 'create');
        assert.equal(task.operation, 'create');
        assert.equal(event.fields.type, 'Estudio');
        assert.equal(event.fields.date, slot.date);
        assert.equal(task.fields.due, slot.date);
        assert.equal(event.fields.time, slot.start);
        assert.equal(event.fields.course_id, task.fields.course_id);
        assert.ok(scenario.snapshot.cursos.some(course => course.id === event.fields.course_id));
      }
      if (planned) assert.ok(actions.some(action => action.fields.course_id === scenario.priority));
    });
    const variant = { answer: result.answer, schedule, activities: actions.filter(action => action.entity === 'task').map(action => action.fields.title) };
    const known = variants.findIndex(item => JSON.stringify(item) === JSON.stringify(variant));
    if (known < 0) variants.push(variant);
    runs.push({ repetition, variant: known < 0 ? variants.length : known + 1,
      status: result.trace.status, durationMs: result.trace.durationMs, tokens: result.trace.tokens, steps, checks });
  }
  results.push({ scenario: scenario.id, consistent: variants.length === 1, variants, runs });
}

console.log(JSON.stringify({ model: provider.model, repetitions, results }, null, 2));
if (hasFailure) process.exitCode = 1;
