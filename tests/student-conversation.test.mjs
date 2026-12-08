import assert from 'node:assert/strict';
import test from 'node:test';
import { academicIntent } from '../src/academic/agent-request.ts';
import { academicQuery } from '../supabase/functions/adam-chat/academic-query.ts';
import { coordinateAcademicAgents } from '../supabase/functions/adam-chat/agent-orchestrator.ts';
import { conversationContext, summarizeOutcome } from '../supabase/functions/adam-chat/context.ts';
import { createAgentModel } from '../supabase/functions/adam-chat/agent-inference.ts';

const names = ['Matemática Discreta', 'Arquitectura', 'Taller'];
const ids = ['discreta', 'arquitectura', 'taller'];
function session(model) {
  const history = [];
  let score = 8;
  const data = { snapshot: async ({ courseId }) => ({
    fechaLocal: '2026-12-07', cursoSeleccionado: courseId ?? null, cursosOmitidosDelContexto: 0,
    cursos: ids.map((id, index) => ({ id, nombre: names[index], docente: index === 0 ? 'Docente QA' : null, unidades: [] }))
      .filter(course => !courseId || course.id === courseId),
    calculosVerificados: [score, 16, null].flatMap((grade, index) => !courseId || courseId === ids[index]
      ? [summarizeOutcome({ course_id: ids[index], course_name: names[index], goal: 11,
        weight: grade === null ? 0 : 40, contribution: (grade ?? 0) * .4 })] : []),
    evaluacionesRecientes: [{ course_id: ids[0], title: 'Control QA', score, weight: 40 }],
    asistencia: [{ course_id: ids[0], sessions: 8, absences: 1, late: 1, absence_threshold: 25 }],
    tareasPendientes: [
      { course_id: ids[0], title: 'Guía de relaciones', due: '2026-12-08', status: 'Asignada' },
      { course_id: ids[0], title: 'Entrega lejana', due: '2026-12-16', status: 'Pendiente' },
      { course_id: ids[0], title: 'Entrega terminada', due: '2026-12-08', status: 'Completada' },
      { course_id: ids[1], title: 'Proyecto de arquitectura', due: '2026-12-09', status: 'Pendiente' },
    ],
    proximosExamenes: [{ course_id: ids[0], title: 'Parcial', date: '2026-12-10', time: null },
      { course_id: ids[0], title: 'Examen pasado', date: '2026-12-06', time: '10:00' }],
    calendario: [{ course_id: null, type: 'Estudio', title: 'Repaso semanal', date: '2026-12-09', time: '17:30' }],
    recomendacionesDocentes: [{ course_id: ids[0], created_at: '2026-12-04T15:00:00Z', advice: 'Practica relaciones de equivalencia.' }],
  }), calendar: async () => [] };
  return {
    changeGrade(next) { score = next; },
    async ask(question, { courseId } = {}) {
      const mode = academicIntent(question);
      const query = academicQuery(question);
      assert.ok(mode || query, question);
      const previousCourse = history.at(-1)?.trace.academicFocus;
      const result = await coordinateAcademicAgents({ question, previousCourse, courseId,
        ...(mode ? { mode } : { mode: 'query', query }) }, { data, model, prepare: () => assert.fail('La consulta no prepara cambios') });
      assert.equal(result.trace.status, 'completed');
      history.push(result);
      return result;
    },
  };
}

test('conversación natural usa cifras exactas, conserva el curso referido y vuelve a leer una nota modificada', async () => {
  const chat = session(() => assert.fail('Las consultas exactas no requieren inferencia'));
  assert.match((await chat.ask('¿Cómo voy en mis cursos?')).answer, /Discreta: 8\/20[\s\S]*Arquitectura: 16\/20[\s\S]*Taller: sin notas/);
  assert.match((await chat.ask('¿Cuál es mi promedio general?')).answer, /12\/20/);
  assert.match((await chat.ask('¿Cuáles son mis calificaciones?')).answer, /Control QA: 8\/20 \(peso 40 %\)/);
  assert.match((await chat.ask('¿Crees que pueda aprobar todos?')).answer, /Discreta: necesitas 13\/20/);
  const priority = await chat.ask('¿Cuál debería priorizar?');
  assert.equal(priority.trace.academicFocus, 'discreta');
  assert.deepEqual(priority.trace.steps.map(step => step.agent), ['core', 'data', 'detector']);
  assert.match(priority.answer, /Prioriza Matemática Discreta/);
  assert.match((await chat.ask('¿Por qué estoy en riesgo?')).answer, /8\/20 frente a una meta de 11\/20/);
  assert.match((await chat.ask('¿Cuánto necesito para aprobar?')).answer, /Discreta: necesitas 13\/20 de promedio en el 60 %/);
  const scenario = await chat.ask('¿Y si saco 15?');
  assert.match(scenario.answer, /15\/20 en todo el 60 % pendiente de Matemática Discreta, tu nota final sería 12.2\/20/);
  assert.doesNotMatch(scenario.answer, /Arquitectura|Taller/);
  assert.equal(scenario.trace.model, null);
  assert.equal(scenario.trace.tokens, null);
  chat.changeGrade(14);
  assert.match((await chat.ask('¿Cuánto necesito para aprobar?')).answer, /Discreta: necesitas 9\/20/);
  assert.match((await chat.ask('¿Por qué estoy en riesgo?')).answer, /no muestran señales de riesgo/);
  assert.match((await chat.ask('¿Qué tal me está yendo?')).answer, /Discreta: 14\/20/);
});

test('agenda y recomendaciones incluyen registros pertinentes; la tutoría queda disponible para el proveedor', async () => {
  const chat = session();
  const agenda = await chat.ask('¿Qué tengo pendiente esta semana?');
  assert.match(agenda.answer, /Guía de relaciones[\s\S]*Repaso semanal[\s\S]*Examen: Parcial/);
  assert.doesNotMatch(agenda.answer, /00:00|Entrega lejana|Entrega terminada|Examen pasado/);
  assert.match((await chat.ask('¿Qué me recomendó mi profesor?')).answer, /Practica relaciones de equivalencia/);
  assert.match((await chat.ask('¿Quién es mi docente?', { courseId: 'discreta' })).answer, /Matemática Discreta: Docente QA/);
  assert.match((await chat.ask('Ayúdame a priorizar mis tareas', { courseId: 'discreta' })).answer, /Guía de relaciones/);
  assert.match((await chat.ask('¿Cuál es mi nota en Arquitectura?', { courseId: 'discreta' })).answer, /contexto actual es Matemática Discreta/);
  assert.match((await chat.ask('¿Y si saco 15?')).answer, /En cuál de tus cursos/);
  assert.equal(academicQuery('Explícame un ejercicio de Matemática Discreta.'), null);
  assert.equal(academicQuery('Resuelve mi tarea sobre el promedio de tres números'), null);
});

test('la orientación conserva su respaldo, y el visor registra el fallo sin atribuirle la respuesta', async () => {
  const model = createAgentModel([{ kind: 'compatible', model: 'fallo-sintetico', url: 'https://modelo.example/v1/chat/completions', images: false }],
    { send: async () => new Response(null, { status: 503 }) });
  const result = await session(model).ask('¿Cómo puedo mejorar mi rendimiento?');
  assert.match(result.answer, /Matemática Discreta: promedio 8\/20 frente a la meta 11\/20\. Revisa las correcciones de tu última evaluación/);
  assert.equal(result.trace.model, null);
  assert.deepEqual(result.trace.steps.map(step => step.agent), ['core', 'data', 'detector', 'explainer', 'advisor']);
  assert.equal(result.trace.steps.find(step => step.agent === 'explainer').modelAttempts[0].issue, 'provider_error');
});

test('el historial reutiliza el contexto académico del hilo y excluye memoria o adjuntos sin permiso vigente', async () => {
  const row = (content, permissions = []) => ({ role: 'assistant', content, created_at: '2026-12-06T00:00:00Z',
    ai_private: permissions.length > 0, agent_execution: { contextPermissions: permissions } });
  const rows = [row('Tutoría normal'), row('Nota académica propia', ['academic']), row('Memoria retirada', ['study']),
    row('Adjunto de otro turno', ['files']), { ...row('Contexto privado anterior'), ai_private: true }];
  const db = { from: () => {
    const chain = { then: resolve => Promise.resolve({ data: rows, error: null }).then(resolve) };
    for (const method of ['select', 'eq', 'neq', 'lt', 'order', 'limit']) chain[method] = () => chain;
    return chain;
  } };
  const actual = await conversationContext(db, 'alumno', { thread_id: 'hilo', created_at: '2026-12-07', content: 'nota' },
    true, new Set(['academic', 'history']));
  assert.deepEqual(new Set(actual.turns.map(turn => turn.content)), new Set(['Tutoría normal', 'Nota académica propia']));
  assert.ok(actual.memory.every(turn => ['Tutoría normal', 'Nota académica propia'].includes(turn.content)));
});
