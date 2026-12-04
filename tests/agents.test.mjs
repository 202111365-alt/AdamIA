import assert from 'node:assert/strict';
import test from 'node:test';
import { academicIntent } from '../src/academic/agent-request.ts';
import { findStudyBlocks, parseAvailability } from '../supabase/functions/adam-chat/agent-advisor.ts';
import { collectAcademicData } from '../supabase/functions/adam-chat/agent-data.ts';
import { detectAcademicNeeds } from '../supabase/functions/adam-chat/agent-detector.ts';
import { explainAcademicNeeds } from '../supabase/functions/adam-chat/agent-explainer.ts';
import { prepareStudyFollowup } from '../supabase/functions/adam-chat/agent-followup.ts';
import { coordinateAcademicAgents } from '../supabase/functions/adam-chat/agent-orchestrator.ts';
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
  assert.equal(result.trace.tokens, 0);
  assert.ok(result.trace.durationMs >= result.trace.steps[1].durationMs);
  assert.ok(!JSON.stringify(result.trace).includes('Cálculo'));
  assert.match(result.answer, /19:00–19:45/);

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
