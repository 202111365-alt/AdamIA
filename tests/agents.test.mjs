import assert from 'node:assert/strict';
import test from 'node:test';
import { academicIntent } from '../src/academic/agent-request.ts';
import { findStudyBlocks, parseAvailability, runAdvisor } from '../supabase/functions/adam-chat/agent-advisor.ts';
import { collectAcademicData } from '../supabase/functions/adam-chat/agent-data.ts';
import { detectAcademicNeeds } from '../supabase/functions/adam-chat/agent-detector.ts';
import { explainAcademicNeeds, runExplainer } from '../supabase/functions/adam-chat/agent-explainer.ts';
import { prepareStudyFollowup } from '../supabase/functions/adam-chat/agent-followup.ts';
import { coordinateAcademicAgents } from '../supabase/functions/adam-chat/agent-orchestrator.ts';
import { createAgentModel } from '../supabase/functions/adam-chat/agent-inference.ts';
import { summarizeOutcome } from '../supabase/functions/adam-chat/context.ts';
import { prepareCore } from '../supabase/functions/adam-chat/core.ts';

const calculus = '8a13f0a0-3234-44bc-9e7c-4763401b66ca';
const history = '61aed8c3-18dc-4307-9528-aaced20757e7';
const owner = '900e3343-9ad4-4545-95e9-af1e469ac96b';
const snapshot = {
  fechaLocal: '2026-12-03', cursoSeleccionado: null,
  cursos: [{ id: calculus, nombre: 'Cálculo', unidades: [] }, { id: history, nombre: 'Historia', unidades: [] }],
  tareasPendientes: [{ course_id: calculus, title: 'Práctica de límites', due: '2026-12-04', priority: 'Alta', status: 'Pendiente' }],
  proximosExamenes: [{ course_id: calculus, title: 'Examen parcial', date: '2026-12-08', time: '12:00:00' }],
  evaluacionesRecientes: [], cursosOmitidosDelContexto: 0,
  calculosVerificados: [
    summarizeOutcome({ course_id: calculus, course_name: 'Cálculo', goal: 11, weight: 50, contribution: 0 }),
    summarizeOutcome({ course_id: history, course_name: 'Historia', goal: 11, weight: 0, contribution: 0 }),
  ],
};
const calendar = [{ date: '2026-12-07', time: '18:00:00' }];
const availability = 'lunes 18:00–21:00, miércoles 16:30–18:00';
const port = () => ({ snapshot: async () => snapshot, calendar: async () => calendar });
const provider = { kind: 'compatible', model: 'modelo-estudio', url: 'https://model-fixture.example/chat/completions', images: false };
const completion = (output, usage) => Response.json({ model: 'modelo-estudio-actual', usage,
  choices: [{ message: { content: typeof output === 'string' ? output : JSON.stringify(output) } }] });

function coreFacade() {
  const tables = { adam_courses: snapshot.cursos.map(({ id, nombre }) => ({ id, name: nombre })), adam_tasks: [], adam_events: [] };
  return intents => prepareCore({ from(table) {
    return {
      select() { return this; },
      eq(field, value) { assert.equal(field, 'user_id'); assert.equal(value, owner); return this; },
      order() { return this; },
      limit() { return Promise.resolve({ data: tables[table], error: null }); },
    };
  } }, owner, intents);
}

test('agente de datos usa su puerto y rechaza resultados incoherentes', async () => {
  const request = { courseId: calculus, question: 'Revisa mis calificaciones' };
  const result = await collectAcademicData({ ...port(), async snapshot(input) { assert.deepEqual(input, request); return snapshot; } }, request);
  assert.equal(result, snapshot);
  await assert.rejects(collectAcademicData({ ...port(), snapshot: async () => ({ ...snapshot, cursos: [] }) }, request));
});

test('agente detector distingue el cero de la falta de notas; explicador muestra fechas y evidencia', () => {
  const needs = detectAcademicNeeds(snapshot);
  assert.equal(needs.difficult, 1);
  assert.equal(needs.ungraded, 1);
  assert.deepEqual(needs.courses[0].deadlines, ['2026-12-04', '2026-12-08']);
  const answer = explainAcademicNeeds(snapshot, needs);
  assert.match(answer, /Cálculo · 0\/20/);
  assert.match(answer, /22\/20/);
  assert.match(answer, /Práctica de límites/);
  assert.match(answer, /Examen parcial/);
  assert.doesNotMatch(answer, /Historia · 0\/20/);
});

test('agente orientador respeta los rangos declarados, evita cruces y rechaza disponibilidad ambigua', () => {
  const slots = parseAvailability(availability, snapshot.fechaLocal);
  assert.deepEqual(slots, [{ date: '2026-12-07', start: 1080, end: 1260 }, { date: '2026-12-09', start: 990, end: 1080 }]);
  assert.deepEqual(parseAvailability('No puedo lunes 18:00–20:00; sí martes 08:30 a 09:30', snapshot.fechaLocal),
    [{ date: '2026-12-08', start: 510, end: 570 }]);
  assert.deepEqual(parseAvailability('lunes 6:00 a 8:00 p.m. y viernes 24:00 a 24:30', snapshot.fechaLocal), []);
  assert.deepEqual(parseAvailability('lunes 19:00 a 19:20; 2026-12-20 18:00-20:00', snapshot.fechaLocal), []);
  const blocks = findStudyBlocks(detectAcademicNeeds(snapshot), slots, calendar);
  assert.deepEqual(blocks.map(({ date, start, end, courseId }) => ({ date, start, end, courseId })), [
    { date: '2026-12-07', start: 1140, end: 1185, courseId: calculus },
    { date: '2026-12-09', start: 990, end: 1035, courseId: calculus },
  ]);
});

test('el orientador descuenta eventos del día anterior y respeta los segundos de calendario', async () => {
  const windows = parseAvailability('viernes 00:00–02:00', snapshot.fechaLocal);
  const occupied = [{ date: '2026-12-03', time: '23:30:30' }, { date: '2026-12-04', time: '01:02:30' }];
  const blocks = findStudyBlocks(detectAcademicNeeds(snapshot), windows, occupied);
  assert.deepEqual(blocks.map(({ start, end }) => [start, end]), [[31, 62]]);
  await coordinateAcademicAgents({ mode: 'plan', question: 'viernes 00:00–02:00' }, {
    data: { ...port(), async calendar(first, last) {
      assert.deepEqual([first, last], ['2026-12-03', '2026-12-04']);
      return occupied;
    } }, prepare: coreFacade(),
  }).then(result => assert.equal(result.trace.status, 'completed'));
});

test('agente de seguimiento usa las acciones tipadas de Core y devuelve una propuesta completa', async () => {
  const blocks = findStudyBlocks(detectAcademicNeeds(snapshot), parseAvailability(availability, snapshot.fechaLocal), calendar);
  const output = await prepareStudyFollowup(blocks, coreFacade());
  assert.deepEqual(output.proposal.actions.map(action => action.entity), ['event', 'task', 'event', 'task']);
  assert.deepEqual(output.proposal.study_schedule[0], {date: '2026-12-07', start: '19:00', end: '19:45'});
  assert.ok(output.proposal.actions.every(action => action.operation === 'create' && action.data.course_id === calculus));
  assert.equal((await prepareStudyFollowup(blocks, async () => ({ answer: 'Rechazado', proposal: null }))).proposal, null);
});

test('Core enruta la solicitud personal, coordina cinco agentes y mide ejecución sin inferencia', async t => {
  const prompt = 'Analiza mis calificaciones, identifica los cursos donde tengo dificultades y organiza un horario de estudio para mejorar mi rendimiento';
  assert.equal(academicIntent(prompt), 'plan');
  assert.equal(academicIntent('Analiza mis notas'), 'diagnosis');
  assert.equal(academicIntent('Calcula qué nota necesito en el curso'), null);
  assert.equal(academicIntent('Crea un plan de estudio para aprender inglés'), null);
  assert.equal(academicIntent('Analiza el riesgo eléctrico'), null);
  let clock = 0;
  const deps = { data: port(), prepare: coreFacade(), now: () => ++clock };
  const missing = await coordinateAcademicAgents({ mode: 'plan', question: prompt }, deps);
  assert.match(missing.answer, /¿Qué días y horas tienes disponibles/);
  assert.equal(missing.trace.status, 'needs_input');
  assert.equal(missing.proposal, null);
  assert.deepEqual(missing.trace.steps.map(step => step.agent), ['core', 'data', 'detector', 'explainer', 'advisor']);
  const input = { mode: 'plan', question: availability };
  const result = await coordinateAcademicAgents(input, deps);
  assert.deepEqual(result.trace.steps.map(step => step.agent), ['core', 'data', 'detector', 'explainer', 'advisor', 'followup']);
  assert.equal(result.trace.model, null);
  assert.equal(result.trace.tokens, null);
  assert.ok(result.trace.durationMs >= result.trace.steps[1].durationMs);
  assert.ok(!JSON.stringify(result.trace).includes('Cálculo'));
  assert.match(result.answer, /19:00–19:45/);
  const preview = await coordinateAcademicAgents(input, { ...deps, allowStudyActions: false });
  assert.deepEqual(preview.trace.steps.map(step => step.agent), result.trace.steps.map(step => step.agent));
  assert.match(preview.answer, /19:00–19:45/);
  assert.equal(preview.proposal, null);

  const measured = [];
  for (let run = 0; run < 25; run++) {
    const sample = await coordinateAcademicAgents(input, { data: port(), prepare: coreFacade() });
    assert.equal(sample.answer, result.answer);
    measured.push(sample.trace.durationMs);
  }
  const p95 = measured.sort((a, b) => a - b)[Math.ceil(.95 * measured.length) - 1];
  t.diagnostic(`Planificador, 25 ejecuciones con repositorio simulado: p95 ${p95} ms`);
  assert.ok(p95 < 500);
});

test('Core registra fallos de etapa sin exponer errores internos ni preparar cambios parciales', async () => {
  const result = await coordinateAcademicAgents({ mode: 'plan', question: availability }, {
    data: { ...port(), async calendar() { throw new Error('detalle interno'); } }, prepare: coreFacade(),
  });
  assert.equal(result.trace.status, 'failed');
  assert.equal(result.trace.steps.at(-1).agent, 'advisor');
  assert.ok(result.trace.steps.at(-1).recovery);
  assert.equal(result.proposal, null);
  assert.doesNotMatch(JSON.stringify(result), /detalle interno/);
});

test('Core acota el calendario y el lote incluso si hay disponibilidad para los siete días', async () => {
  const days = 'viernes 08:00–10:00; sábado 08:00–10:00; domingo 08:00–10:00; lunes 08:00–10:00; martes 08:00–10:00; miércoles 08:00–10:00; jueves 08:00–10:00';
  const bounded = await coordinateAcademicAgents({ mode: 'plan', question: days }, { data: port(), prepare: coreFacade() });
  assert.equal(bounded.proposal.study_schedule.length, 4);
  assert.equal(bounded.proposal.actions.length, 8);
  const saturated = await coordinateAcademicAgents({ mode: 'plan', question: days }, {
    data: { ...port(), calendar: async () => Array.from({ length: 501 }, () => calendar[0]) }, prepare: coreFacade(),
  });
  assert.equal(saturated.proposal, null);
  assert.match(saturated.answer, /500 eventos/);
});

test('explicador usa instrucciones y contrato propios; la decisión guía el texto con cifras verificadas', async () => {
  const needs = detectAcademicNeeds(snapshot);
  const model = createAgentModel([provider], { send: async (url, init) => {
    assert.equal(url, provider.url);
    const payload = JSON.parse(init.body);
    assert.match(payload.messages[0].content, /explicador de AdamIA/);
    assert.deepEqual(JSON.parse(payload.messages[1].content).courses[0], {
      course: 1, risk: true, deadlines: 2, focus: ['deadline', 'recovery', 'revise_goal'],
    });
    assert.equal(payload.response_format.schema.properties.items.type, 'array');
    assert.equal(payload.response_format.schema.properties.items.minItems, 1);
    assert.equal(payload.response_format.schema.properties.items.maxItems, 1);
    assert.ok(payload.max_tokens <= 512);
    assert.doesNotMatch(payload.messages[1].content, /Cálculo|Historia|@urp|8a13f0a0|22\/20/);
    return completion({ items: [{ course: 1, focus: 'revise_goal' }] }, { total_tokens: 43 });
  } });
  const accepted = await runExplainer(snapshot, needs, model);
  assert.match(accepted.answer, /Cálculo · 0\/20 con 50 % evaluado, meta 11\/20/);
  assert.match(accepted.answer, /22\/20/);
  assert.match(accepted.answer, /Revisa la viabilidad de la meta/);
  assert.equal(accepted.attempts[0].model, 'modelo-estudio-actual');
  assert.equal(accepted.attempts[0].tokens, 43);
  const unsafe = createAgentModel([provider], { send: async () => completion({ items: [{ course: 1, focus: 'recovery', grade: 20 }] }) });
  const rejected = await runExplainer(snapshot, needs, unsafe);
  assert.equal(rejected.answer, explainAcademicNeeds(snapshot, needs));
  assert.equal(rejected.attempts[0].issue, 'invalid_output');
  assert.equal(rejected.attempts[0].status, 'rejected');
  assert.equal(rejected.attempts[0].tokens, null);
});

test('el explicador aplica la única recomendación posible sin consumir tokens', async () => {
  const emptyGrades = { ...snapshot, cursos: [snapshot.cursos[1]], tareasPendientes: [], proximosExamenes: [], calculosVerificados: [] };
  const result = await runExplainer(emptyGrades, detectAcademicNeeds(emptyGrades), async () => assert.fail('No hace falta llamar al modelo'));
  assert.match(result.answer, /Historia · sin notas registradas/);
  assert.match(result.answer, /Registra tus evaluaciones/);
  assert.deepEqual(result.attempts, []);
  assert.equal(result.selected, false);
});

test('orientador asigna actividades a bloques válidos y delega solamente propuestas a Core', async () => {
  const baseNeeds = detectAcademicNeeds(snapshot);
  const needs = { ...baseNeeds, courses: baseNeeds.courses.map(course => course.id === history ? { ...course, score: 3 } : course) };
  const slots = findStudyBlocks(needs, parseAvailability(availability, snapshot.fechaLocal), calendar);
  const model = createAgentModel([provider], { send: async (_url, init) => {
    const payload = JSON.parse(init.body);
    assert.match(payload.messages[0].content, /orientador de AdamIA/);
    const input = JSON.parse(payload.messages[1].content);
    assert.deepEqual(input.courses.map(course => course.course), [1, 2]);
    assert.deepEqual(input.blocks.map(block => block.minutes), [45, 45]);
    assert.deepEqual(input.blocks.map(block => block.mockCourses), [[1], undefined]);
    assert.equal(payload.response_format.schema.properties.assignments.maxItems, 2);
    assert.doesNotMatch(payload.messages[1].content, /Cálculo|Historia|18:00|2026-12/);
    return completion({ assignments: [{ course: 1, activity: 'mock' }, { course: 2, activity: 'recall' }] },
      { prompt_tokens: 35, completion_tokens: 10 });
  } });
  const result = await runAdvisor(needs, slots, model);
  assert.equal(result.selected, true);
  assert.equal(result.attempts[0].tokens, 45);
  assert.deepEqual(result.blocks.map(({ date, start, end }) => ({ date, start, end })), slots.map(({ date, start, end }) => ({ date, start, end })));
  assert.deepEqual(result.blocks.map(block => block.courseId), [calculus, history]);
  const draft = await prepareStudyFollowup(result.blocks, coreFacade());
  assert.deepEqual(draft.proposal.actions.filter(action => action.entity === 'task').map(action => action.data.title),
    ['Resolver un simulacro · Cálculo', 'Practicar recuperación de conceptos · Historia']);
  const unsafe = createAgentModel([provider], { send: async () => completion({ assignments: [{ course: 99, activity: 'practice' }] }) });
  const rejected = await runAdvisor(needs, slots, unsafe);
  assert.deepEqual(rejected.blocks, slots);
  assert.equal(rejected.attempts[0].status, 'rejected');
});

test('el orientador recurre al plan verificado si el simulacro terminaría después del examen', async () => {
  const needs = detectAcademicNeeds(snapshot);
  const slots = findStudyBlocks(needs, parseAvailability('martes 11:30–13:00', snapshot.fechaLocal), []);
  const model = createAgentModel([provider], { send: async (_url, init) => {
    const payload = JSON.parse(init.body);
    assert.deepEqual(payload.response_format.schema.properties.assignments.items.properties.activity.enum, ['practice', 'recall']);
    assert.equal('mockCourses' in JSON.parse(payload.messages[1].content).blocks[0], false);
    return completion({ assignments: [{ course: 1, activity: 'mock' }] }, { total_tokens: 30 });
  } });
  const result = await runAdvisor(needs, slots, model);
  assert.equal(result.selected, false);
  assert.deepEqual(result.blocks, slots);
  assert.deepEqual(result.attempts.map(attempt => [attempt.status, attempt.issue, attempt.tokens]), [['rejected', 'invalid_output', 30]]);
});

test('Core coordina ambas inferencias con límite de intentos y conserva la propuesta al recuperarse', async () => {
  const alternate = { ...provider, model: 'alternativo', url: 'https://backup-fixture.example/chat/completions' };
  const model = createAgentModel([provider, alternate], { send: async (url, init) => {
    if (url === provider.url) return new Response(null, { status: 429 });
    const { messages } = JSON.parse(init.body);
    return messages[0].content.includes('explicador') ? completion({ items: [{ course: 1, focus: 'recovery' }] }, { total_tokens: 15 })
      : completion('Texto inválido con notas inventadas 20/20', { total_tokens: 8 });
  } });
  const result = await coordinateAcademicAgents({ mode: 'plan', question: availability }, { data: port(), prepare: coreFacade(), model });
  assert.equal(result.trace.status, 'completed');
  assert.equal(result.trace.tokens, null);
  const steps = result.trace.steps.filter(step => step.modelAttempts);
  assert.deepEqual(steps.map(step => step.agent), ['explainer', 'advisor']);
  assert.deepEqual(steps.map(step => step.modelAttempts.map(attempt => [attempt.status, attempt.tokens])),
    [[['failed', null], ['completed', 15]], [['failed', null], ['failed', 8]]]);
  assert.match(steps[0].recovery, /proveedor alternativo/);
  assert.match(steps[1].recovery, /reglas deterministas/);
  assert.ok(result.proposal?.study_schedule.length);
  assert.doesNotMatch(result.answer, /Texto inválido/);
});

test('el adaptador Gemini registra el consumo y conserva el límite de salida sin parámetros retirados', async () => {
  const model = createAgentModel([{ ...provider, kind: 'gemini' }], { send: async (_url, init) => {
    const { generationConfig } = JSON.parse(init.body);
    assert.equal(generationConfig.maxOutputTokens, 512);
    assert.equal('temperature' in generationConfig, false);
    return Response.json({ modelVersion: 'gemini-fixture', usageMetadata: { totalTokenCount: 38 },
      candidates: [{ content: { parts: [{ thought: true, text:'privado' }, { text: '{"ok":true}' }] } }] });
  } });
  const result = await model('instrucción', {}, { type: 'object' });
  assert.deepEqual(result.output, { ok: true });
  assert.equal(result.attempts[0].tokens, 38);
  assert.deepEqual(result.attempts.map(attempt => attempt.model), ['gemini-fixture']);
});

test('la traza distingue un tiempo de espera de una salida inválida y una cancelación evita nuevas llamadas', async () => {
  const alternate = { ...provider, model: 'alternativo', url: 'https://backup-fixture.example/chat/completions' };
  const abort = new AbortController();
  let requests = 0;
  const model = createAgentModel([provider, alternate], { signal: abort.signal, send: async () => {
    requests++;
    throw new DOMException('Tiempo agotado', 'TimeoutError');
  } });
  const result = await model('instrucción', {}, { type: 'object' });
  assert.equal(result.output, null);
  assert.deepEqual(result.attempts.map(attempt => attempt.issue), ['timeout', 'timeout']);
  abort.abort();
  assert.deepEqual(await model('instrucción', {}, { type: 'object' }), { output: null, attempts: [] });
  assert.equal(requests, 2);
});
