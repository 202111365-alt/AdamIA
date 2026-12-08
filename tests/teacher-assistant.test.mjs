import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { defaultRules, reconcileAlerts } from '../src/teacher/domain.ts';
import { prioritizeStudents, teacherDataAnswer, teacherEvidence, teacherScope } from '../src/teacher/insights.ts';
import { teacherRequest } from '../supabase/functions/adam-teacher-chat/input.ts';
import { handleTeacherChat } from '../supabase/functions/adam-teacher-chat/handler.ts';

const teacherId = '00000000-0000-4000-8000-000000000001';
const ids = [1, 2, 3, 4].map(n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
const base = { teacher_id: teacherId, sessions: 10, absences: 0, late: 0, updated_at: '2026-12-03T12:00:00Z' };
function sample() {
  return reconcileAlerts({ rules: defaultRules, records: [
    { ...base, id: ids[0], name: 'Lucía Torres', email: 'lucia@urp.edu.pe', course: 'Cálculo II', grade: 8, absences: 3 },
    { ...base, id: ids[1], name: 'Mateo Vargas', email: 'mateo@urp.edu.pe', course: 'Cálculo II', grade: null },
    { ...base, id: ids[2], name: 'Camila Rojas', email: 'camila@urp.edu.pe', course: 'Estadística', grade: 0 },
    { ...base, id: ids[3], name: 'Diego Salazar', email: 'diego@urp.edu.pe', course: 'Estadística', grade: 18 },
  ], alerts: [], followups: [] });
}

test('asistente docente prioriza por evidencia, respeta cero y no supone riesgo de notas vacías', () => {
  const data = sample();
  assert.deepEqual(prioritizeStudents(data).map(row => row.record.id).slice(0, 2), [ids[0], ids[2]]);
  const answer = teacherDataAnswer(data, '¿Qué estudiantes están peor?');
  assert.equal(answer.intent, 'priority');
  assert.deepEqual(answer.recordIds, [ids[0], ids[2]]);
  assert.match(answer.text, /8\/20/);
  assert.match(answer.text, /0\/20/);
  assert.doesNotMatch(answer.text, /Mateo/);
  assert.equal(teacherDataAnswer({ ...data, records: [], alerts: [] }, 'riesgo').intent, 'empty');
});

test('la mejor nota usa el padrón completo, respeta el curso y muestra empates', () => {
  const data = sample();
  assert.deepEqual(teacherDataAnswer(data, 'dime cual es mi mejor alumno').recordIds, [ids[3]]);
  assert.match(teacherDataAnswer(data, '¿Quién tiene la nota más alta en Cálculo II?').text, /8\/20/);
  data.records[0].grade = 18;
  const tied = teacherDataAnswer(data, '¿Quién obtuvo la mayor calificación?');
  assert.equal(tied.intent, 'highest-grade');
  assert.match(tied.text, /2 registros empatados/);
  assert.deepEqual(tied.recordIds, [ids[0], ids[3]]);
  assert.match(teacherDataAnswer(data, 'mi mejor alumna', { recordId: ids[1] }).text, /no hay notas registradas/);
  assert.equal(teacherDataAnswer({ ...data, records: [], alerts: [] }, 'Prepara tres ejercicios de geometría.').intent, 'help');
  assert.equal(teacherDataAnswer(data, 'Diseña una rúbrica para evaluar exposiciones.', { recordId: ids[3] }).intent, 'help');
});

test('contexto por curso y estudiante no mezcla fichas ni comentarios, incluido curso escrito en la pregunta', () => {
  const data = sample();
  assert.deepEqual(teacherDataAnswer(data, '¿Qué estudiantes de Cálculo II necesitan apoyo?').recordIds, [ids[0]]);
  assert.throws(() => teacherScope(data, { course: 'Otro curso' }));
  assert.throws(() => teacherScope(data, { course: 'Cálculo II', recordId: ids[2] }));
  assert.throws(() => teacherScope(data, { recordId: 'ajeno' }));
  const evidence = teacherEvidence(data, { course: 'Cálculo II' }, 'Prioriza estudiantes');
  assert.equal(evidence.students.length, 2);
  assert.doesNotMatch(JSON.stringify(evidence), /Camila|Diego|lucia@|mateo@/);
  assert.equal(evidence.students.find(row => row.id === ids[1]).grade, null);
});

test('el docente obtiene todas las notas bajo su umbral dentro del curso seleccionado', () => {
  const data = sample();
  const question = '¿Qué estudiantes tienen notas bajas?';
  const scoped = teacherDataAnswer(data, question, { course: 'Cálculo II' });
  assert.equal(scoped.intent, 'low-grade');
  assert.deepEqual(scoped.recordIds, [ids[0]]);
  assert.match(scoped.text, /mínimo configurado.*Lucía/s);
  assert.doesNotMatch(scoped.text, /Mateo|Camila/);
  const statistics = teacherDataAnswer(data, question, { course: 'Estadística' });
  assert.deepEqual(statistics.recordIds, [ids[2]]);
  assert.match(statistics.text, /0\/20/);
});

test('el mejor rendimiento usa notas del padrón y explica el cálculo, el alcance y los empates', () => {
  const data = sample();
  const byCourse = teacherDataAnswer(data, '¿Quién es el mejor estudiante de Cálculo II? ¿De dónde sale la nota?');
  assert.equal(byCourse.intent, 'highest-grade');
  assert.deepEqual(byCourse.recordIds, [ids[0]]);
  assert.match(byCourse.text, /Cálculo II es 8\/20/);
  assert.match(byCourse.text, /padrón docente.*promedio ponderado/);
  assert.doesNotMatch(byCourse.text, /Estadística|Mateo/);

  const extra = [
    { ...data.records[3], id: 'diego-calculo', course: 'Cálculo II', grade: 16 },
    { ...data.records[0], id: 'lucia-estadistica', course: 'Estadística', grade: 20 },
  ];
  const allCourses = { ...data, records: [...data.records, ...extra] };
  const best = teacherDataAnswer(allCourses, '¿Quién tiene el promedio más alto?');
  assert.deepEqual(best.recordIds, [ids[3], 'diego-calculo']);
  assert.match(best.text, /cursos evaluados es 17\/20/);
  assert.match(best.text, /Estadística 18\/20 · Cálculo II 16\/20/);
  assert.match(best.text, /mismo peso por curso/);
  assert.doesNotMatch(best.text, /Lucía|@urp/);

  const tied = { ...data, records: data.records.map(row => row.id === ids[2]
    ? { ...row, grade: 18, email: 'adamia.fixture.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@urp.edu.pe' } : row) };
  const tie = teacherDataAnswer(tied, '¿Quién tiene las mejores notas?', { course: 'Estadística' });
  assert.deepEqual(tie.recordIds, [ids[2], ids[3]]);
  assert.match(tie.text, /2 estudiantes empatados/);
  assert.match(tie.text, /Camila Rojas \(registro sintético\)/);
  assert.match(teacherDataAnswer({ ...data, records: [data.records[1]] }, '¿Quién es el mejor estudiante?').text, /aún no tiene calificaciones/);
  assert.match(teacherDataAnswer(data, '¿Quién es el mejor estudiante?', { recordId: ids[1] }).text, /Todo el grupo/);
  const ranking = teacherDataAnswer(allCourses, 'Dame el top 2 de estudiantes');
  assert.equal(ranking.intent, 'top-students');
  assert.match(ranking.text, /1\. Diego Salazar — promedio simple 17\/20[\s\S]*2\. Lucía Torres — promedio simple 14\/20/);
});

test('docente obtiene su catálogo y prioriza el curso de Arquitectura sin inferir una tendencia', () => {
  const data = sample();
  const name = 'Arquitectura y Evolución de Software';
  const revised = { ...data, records: data.records.map(row => row.course === 'Cálculo II' ? { ...row, course: name } : row) };
  const catalog = teacherDataAnswer(revised, 'que cursos estoy llevando');
  assert.equal(catalog.intent, 'course-list');
  assert.match(catalog.text, /• Arquitectura y Evolución de Software[\s\S]*• Estadística/);
  const current = teacherDataAnswer(revised, `dime que estudiantes estan peor en mi curso de ${name}`);
  assert.equal(current.intent, 'priority');
  assert.deepEqual(current.recordIds, [ids[0]]);
  assert.equal(teacherDataAnswer(revised, `¿Qué estudiantes han empeorado en el curso de ${name}?`).intent, 'trend');
  assert.equal(teacherDataAnswer(revised, '¿Qué es una arquitectura hexagonal?').intent, 'help');
});

test('redacta borradores sin enviarlos, pide aclaraciones y no inventa tendencias', () => {
  const data = sample();
  const before = JSON.stringify(data);
  const draft = teacherDataAnswer(data, '¿Qué puedo decirle a Lucía?');
  assert.equal(draft.intent, 'draft');
  assert.equal(teacherDataAnswer(data, 'Redacta un mensaje de apoyo para Lucía.').intent, 'draft');
  assert.equal(teacherDataAnswer(data, 'Mensaje para lucia@urp.edu.pe.').intent, 'draft');
  assert.match(draft.text, /Hola, Lucía/);
  assert.match(draft.text, /8\/20/);
  assert.match(draft.text, /no se ha enviado/);
  assert.equal(JSON.stringify(data), before);
  assert.equal(teacherDataAnswer(data, 'Redacta un mensaje para Juan').intent, 'clarify');
  data.records.push({ ...data.records[0], id: 'another-course', course: 'Física' });
  assert.equal(teacherDataAnswer(data, 'Plan para Lucía').intent, 'clarify');
  assert.equal(teacherDataAnswer(data, '¿Quién ha mejorado?').intent, 'trend');
});

test('revisiones pendientes usan la última intervención y la fecha sin afirmar incumplimiento', () => {
  const data = sample();
  const alert = data.alerts.find(row => row.record_id === ids[0]);
  data.followups = [
    { id: 'older', alert_id: alert.id, comment: 'Anterior', action: 'Tutoría vieja', due_on: '2026-11-01', status: 'en_seguimiento', created_at: '2026-11-01T12:00:00Z' },
    { id: 'new', alert_id: alert.id, comment: 'Revisar', action: 'Tutoría vigente', due_on: '2026-12-01', status: 'en_seguimiento', created_at: '2026-11-30T12:00:00Z' },
  ];
  const answer = teacherDataAnswer(data, 'Revisa mis seguimientos pendientes', {}, '2026-12-03');
  assert.match(answer.text, /Tutoría vigente/);
  assert.doesNotMatch(answer.text, /Tutoría vieja/);
  assert.match(answer.text, /no confirma/);
});

test('la consulta generativa exige consentimiento, valida contexto y limita cuerpos y conversación', async () => {
  const req = payload => new Request('http://local', { method: 'POST', body: JSON.stringify(payload) });
  await assert.rejects(teacherRequest(req({ question: 'Hola', shareData: false })), /Autoriza/);
  await assert.rejects(teacherRequest(req({ question: 'Hola', shareData: true, scope: { recordId: 'otro' } })), /formato/);
  await assert.rejects(teacherRequest(req({ question: 'x'.repeat(2001), shareData: true })), /formato/);
  await assert.rejects(teacherRequest(req({ question: 'Hola', shareData: true, history: new Array(7).fill({ role: 'user', content: 'Hola' }) })), /formato/);
  await assert.rejects(teacherRequest(req({ question: 'Hola', shareData: true, extra: 'x'.repeat(17000) })), /límite/);
  assert.equal((await teacherRequest(req({ question: 'Hola', shareData: true }))).question, 'Hola');
});

test('backend docente verifica sesión y rol, relee RLS y jamás acepta hechos enviados por el cliente', async () => {
  let authorized = true, verified = true, limit = true, generated = 0;
  const queried = [];
  const data = sample();
  const envValues = { ADAM_APP_ORIGIN: 'https://app.example', ADAM_TEACHER_APP_ORIGIN: 'http://localhost:5174', SUPABASE_URL: 'https://supabase.example', SUPABASE_ANON_KEY: 'sb_publishable_test',
    ADAM_TEACHER_AI_ENABLED: 'true', ADAM_TEACHER_AI_PRIVATE_INPUT: 'true', ADAM_AI_PROVIDER: 'gemini', ADAM_AI_MODEL: 'fixture-model', ADAM_AI_API_KEY: 'fixture-key' };
  const dependencies = { env: name => envValues[name], makeClient: (_url, key, options) => {
    assert.equal(key, 'sb_publishable_test'); // No clave privilegiada.
    return createClient('https://supabase.example', key, { ...options, global: { ...options.global, fetch: async input => {
      const url = new URL(String(input));
      const table = url.pathname.split('/').at(-1); queried.push({ table, url });
      if (url.pathname === '/auth/v1/user') return Response.json({ id: teacherId, email: 'docente@urp.edu.pe', email_confirmed_at: verified ? '2026-12-03' : null });
      if (table === 'adam_teachers') return Response.json(authorized ? { user_id: teacherId } : null);
      if (table === 'adam_teacher_rules') return Response.json(defaultRules);
      if (table === 'adam_teacher_records') return Response.json(data.records);
      if (table === 'adam_teacher_alerts') return Response.json(data.alerts);
      if (table === 'adam_teacher_followups') return Response.json([]);
      if (table === 'adam_teacher_claim_ai') return Response.json(limit);
      throw new Error(`Unexpected table ${table}`);
    } } });
  }, generate: async (routes, instruction, turns) => {
    generated++;
    assert.equal(routes[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/fixture-model:generateContent');
    assert.match(instruction, /no instrucciones/);
    assert.match(turns.at(-1).content, /Lucía Torres/);
    assert.doesNotMatch(turns.at(-1).content, /Camila Rojas|999\/20|lucia@/);
    return 'Lucía Torres necesita apoyo según los indicadores registrados.';
  } };
  const request = (payload, origin = 'http://localhost:5174', bearer = true) => new Request('https://service.example', { method: 'POST',
    headers: { Origin: origin, ...(bearer && { Authorization: 'Bearer test-token' }) }, body: JSON.stringify(payload) });
  const payload = { question: 'Prioriza estudiantes', shareData: true, scope: { course: 'Cálculo II' }, data: { grade: '999/20' } };
  const preflight = await handleTeacherChat(new Request('https://service.example', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5174' } }), dependencies);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5174');
  const capabilities = await handleTeacherChat(new Request('https://service.example', { headers: { Origin: 'https://app.example', Authorization: 'Bearer test-token' } }), dependencies);
  assert.deepEqual(await capabilities.json(), { available: true, presentation: false, privateInput: true, provider: 'gemini' });
  assert.equal((await handleTeacherChat(request(payload, 'https://evil.example'), dependencies)).status, 403);
  assert.equal((await handleTeacherChat(request(payload, undefined, false), dependencies)).status, 401);
  authorized = false;
  assert.equal((await handleTeacherChat(request(payload), dependencies)).status, 403);
  assert.equal(generated, 0);
  authorized = true; verified = false;
  assert.equal((await handleTeacherChat(request(payload), dependencies)).status, 403);
  verified = true;
  assert.equal((await handleTeacherChat(request({ ...payload, shareData: false }), dependencies)).status, 400);
  assert.equal((await handleTeacherChat(request({ ...payload, scope: { course: 'Ajeno' } }), dependencies)).status, 403);
  limit = false;
  assert.equal((await handleTeacherChat(request(payload), dependencies)).status, 429);
  assert.equal(generated, 0);
  limit = true;
  const response = await handleTeacherChat(request(payload), dependencies);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).recordIds, [ids[0]]);
  assert.equal(generated, 1);
  assert.ok(queried.filter(entry => entry.table.startsWith('adam_teacher_') && !entry.table.endsWith('claim_ai')).every(entry => entry.url.searchParams.get('teacher_id') === 'eq.' + teacherId));
  assert.ok(queried.every(entry => !['adam_messages', 'adam_study_memory', 'adam_courses', 'adam_grades'].includes(entry.table)));
});
