import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { boundedJson, modelResult, validateAttachment, validateAttachments } from '../supabase/functions/adam-chat/input.ts';
import { officeText } from '../supabase/functions/adam-chat/office.ts';
import { officeFiles } from './office-fixture.mjs';
import { strToU8, zipSync } from 'fflate';
import { resolveProvider } from '../supabase/functions/adam-chat/provider.ts';
import { academicContext, studentMemory, summarizeOutcome } from '../supabase/functions/adam-chat/context.ts';
import { chatInstruction } from '../supabase/functions/adam-chat/instructions.ts';
import { studentDataAnswer } from '../src/academic/student-answers.ts';
import { publicStudyQuestion } from '../src/academic/presentation-prompts.ts';
import { academicDataPort } from '../supabase/functions/adam-chat/agent-data.ts';
import { detectAcademicNeeds } from '../supabase/functions/adam-chat/agent-detector.ts';

test('el tutor admite preguntas generales nuevas y detecta correos y consultas sobre notas privadas', () => {
  assert.equal(publicStudyQuestion(' Explícame las tablas de verdad. '), 'Explícame las tablas de verdad.');
  assert.equal(publicStudyQuestion('Escribe a persona@ejemplo.org'), null);
  assert.equal(publicStudyQuestion('Analiza mis notas'), null);
  assert.equal(publicStudyQuestion('Qué le digo a Ana Ruiz', 'Ana Ruiz'), null);
});

test('el alumno obtiene una recomendación y puede preguntar por la nota más baja en el mismo hilo', () => {
  const data = {
    profile: { passingGrade: 11 }, tasks: [], events: [],
    courses: [
      {id: 'a', name: 'Arquitectura y Evolución de Software'},
      {id: 'b', name: 'Matemática Discreta'},
      {id: 'c', name: 'Taller de Proyectos 2'},
      {id: 'd', name: 'Sin evaluación'},
    ],
    grades: [
      {courseId:'a', score:9, weight:100}, {courseId:'b', score:16, weight:100},
      {courseId:'c', score:17, weight:100},
    ],
  };
  const question = 'Mira mis notas que tengoy dime en que curso deberia estudiar mas';
  assert.match(studentDataAnswer(data, 'dime que cursos llevo'), /Llevas 4 cursos[\s\S]*• Arquitectura y Evolución de Software[\s\S]*• Sin evaluación/);
  assert.match(studentDataAnswer(data, 'dime como mejoro mis notas'), /Empieza por Arquitectura[\s\S]*1\. Dedica[\s\S]*2\. Practica/);
  assert.match(studentDataAnswer(data, 'dime cual es mi nota mas baja y que puedo hacer para mejorarla'), /nota más baja[\s\S]*2\. Practica/);
  assert.match(studentDataAnswer(data, question), /Prioriza Arquitectura y Evolución de Software/);
  assert.match(studentDataAnswer(data, 'que me recomiendas que haga para mejorar?', undefined, undefined, question),
    /Empieza por Arquitectura y Evolución de Software.*9\/20/);
  const followUp = studentDataAnswer(data, 'en cual estoy peor?', undefined, undefined, question);
  assert.match(followUp, /^Tu nota más baja está en Arquitectura y Evolución de Software \(9\/20\)/);
  assert.match(followUp, /Matemática Discreta 16\/20/);
  assert.match(followUp, /cursos con nota registrada/);
  assert.match(studentDataAnswer(data, '¿Y en cuál voy mejor?', undefined, undefined, 'en cual estoy peor?'), /Taller de Proyectos 2 \(17\/20\)/);
  data.grades[1].score = 9;
  assert.match(studentDataAnswer(data, '¿Cuál es mi nota más baja?'), /Arquitectura y Evolución de Software y Matemática Discreta \(9\/20\)/);
  data.grades[1].score = 0;
  assert.match(studentDataAnswer(data, '¿En cuál estoy peor?'), /Matemática Discreta \(0\/20\)/);
});
import { localChatEndpoint, localChatFetch } from '../src/academic/chat-transport.ts';
import { groundCorePlan, parseCorePlan, wantsCore } from '../supabase/functions/adam-chat/core.ts';

test('consentimiento y validación de adjuntos PDF e imágenes en el servidor', async () => {
  const pdf = { mimeType: 'application/pdf', data: Buffer.from('%PDF-1.4\n').toString('base64') };
  assert.deepEqual(validateAttachment(pdf, true, false), pdf);
  assert.throws(() => validateAttachment(pdf, false, true), /habilitado/);
  assert.throws(() => validateAttachment({ ...pdf, mimeType: 'image/png' }, true, true), /formato indicado/);
  assert.throws(() => validateAttachment({ ...pdf, mimeType: 'constructor' }, true, true), /habilitado/);
  assert.throws(() => validateAttachment({ ...pdf, data: 'A'.repeat(4194308) }, true, true), /3 MB/);
  assert.deepEqual(await boundedJson(new Request('http://localhost', { method: 'POST', body: '{"shareAcademic":true}' })), { shareAcademic: true });
  await assert.rejects(boundedJson(new Request('http://localhost', { method: 'POST', body: '[]' })), /formato válido/);
});

test('el modelo solo prepara propuestas válidas sobre registros autorizados', () => {
  const response = (proposal) => JSON.stringify({ answer: 'Revisa la propuesta.', proposal });
  const course = { id: 'mine', name: 'Física' };
  const draft = { kind: 'task.create', title: 'Entrega', due: '2026-12-10', courseId: 'mine', priority: 'Media' };
  assert.equal(modelResult(response(draft), [course], true).proposal.courseId, 'mine');
  assert.equal(modelResult(response(draft), [course], false).proposal, null);
  assert.equal(modelResult(response({ ...draft, courseId: 'foreign' }), [course], true).proposal, null);
  assert.equal(modelResult(response({ ...draft, due: '2026-02-30' }), [course], true).proposal, null);
  assert.equal(modelResult(response({ kind: 'grade.update', gradeId: 'mine', score: 15.25 }), [course], true).proposal, null);
  assert.doesNotMatch(chatInstruction(false, false), /task\.create|grade\.update/);
  assert.doesNotMatch(chatInstruction(true, false), /task\.create|grade\.update/);
  assert.match(chatInstruction(true, true), /task\.create/);
});

test('calcula la meta particular con todos los pesos y detecta metas inviables', () => {
  const course = { course_id: 'id', course_name: 'Cálculo', goal: 12, weight: 60, contribution: 8.6 };
  assert.equal(summarizeOutcome(course).notaMinimaEnPesoPendiente, 8.5);
  assert.match(summarizeOutcome(course).resumenMeta, /Nota mínima necesaria: 8\.5\/20/);
  assert.equal(summarizeOutcome(course).promedioEvaluado, 14.33);
  assert.equal(summarizeOutcome({ ...course, contribution: 0 }).alcanzable, false);
  assert.match(summarizeOutcome({ ...course, contribution: 0 }).resumenMeta, /supera el máximo/);
  assert.equal(summarizeOutcome({ ...course, weight: 100, contribution: 0 }).notaFinal, 0);
});

test('el contexto del curso seleccionado filtra datos de la cuenta antes de limitar registros', async () => {
  const requests = new Map();
  const db = createClient('https://supabase.example', 'sb_publishable_prueba', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, options) => {
      const url = new URL(input);
      const table = url.pathname.split('/').at(-1);
      requests.set(table, { url, body: options.body });
      const matches = url.searchParams.get('id') === 'eq.calculo';
      const rows = table === 'adam_courses' && matches ? [{ id: 'calculo', name: 'Cálculo', units: [] }]
        : table === 'adam_study_memory' ? [{ study_context: '30 min por la tarde' }] : [];
      return Response.json(rows);
    } },
  });
  const context = await academicContext(db, 'estudiante', 'calculo', '¿Qué debo priorizar?');
  assert.equal(context.facts.cursoSeleccionado, 'calculo');
  for (const [table, key] of [['adam_courses', 'id'], ['adam_tasks', 'course_id'], ['adam_events', 'course_id'], ['adam_grades', 'course_id']]) {
    const { searchParams } = requests.get(table).url;
    assert.equal(searchParams.get('user_id'), 'eq.estudiante');
    assert.equal(searchParams.get(key), table === 'adam_grades' ? 'in.(calculo)' : 'eq.calculo');
  }
  assert.deepEqual(JSON.parse(requests.get('adam_chat_outcomes').body), { course_ids: ['calculo'] });
  assert.equal(await studentMemory(db, 'estudiante'), '30 min por la tarde');
  assert.equal(requests.get('adam_study_memory').url.searchParams.get('user_id'), 'eq.estudiante');
  await assert.rejects(academicContext(db, 'estudiante', 'ajeno', '¿Qué debo priorizar?'), /curso seleccionado/);
});

test('Datos y Detector consultan de nuevo las notas, publicaciones y exámenes del curso compartido', async () => {
  const date = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const course = 'curso-estudiante';
  let score = 14;
  const db = createClient('https://academic.test', 'sb_publishable_fixture', {
    auth: { persistSession: false }, global: { fetch: async input => {
      const url = new URL(input);
      const table = url.pathname.split('/').at(-1);
      const kind = url.searchParams.get('kind');
      if (table === 'adam_class_posts') assert.equal(url.searchParams.get('academic_class_id'), 'in.(matricula)');
      const data = {
        adam_courses: [{ id: course, name: 'Cálculo', units: [], academic_class_id: 'matricula' }],
        adam_grades: [{ id: 'nota', course_id: course, title: 'Examen parcial', score, weight: 40 }],
        adam_chat_outcomes: [{ course_id: course, course_name: 'Cálculo', goal: 11, weight: 40, contribution: score * .4 }],
        adam_class_posts: kind === 'eq.task' ? [{ academic_class_id: 'matricula', title: 'Informe docente', due_on: date }]
          : [{ academic_class_id: 'matricula', title: 'Examen docente', due_on: date, starts_at: '18:00:00' }],
        adam_student_exam_calendar: [{ event_date: date, event_time: '18:00:00' }],
        adam_attendance_for_student: [{ course_id: course, sessions: 8, absences: 1, late: 0, absence_threshold: 30 }],
      };
      return Response.json(data[table] ?? []);
    } },
  });
  const data = academicDataPort(db, 'estudiante');
  const first = detectAcademicNeeds(await data.snapshot({ question: 'Analiza mis calificaciones' }));
  assert.equal(first.difficult, 0);
  score = 8;
  const updated = detectAcademicNeeds(await data.snapshot({ question: 'Analiza mis calificaciones' }));
  assert.equal(updated.difficult, 1);
  assert.equal(updated.courses[0].outcome.promedioEvaluado, 8);
  assert.deepEqual(updated.tasks.map(task => task.title), ['Informe docente']);
  assert.deepEqual(updated.exams.map(exam => exam.title), ['Examen docente']);
  assert.deepEqual(await data.calendar(date, date), [{ date, time: '18:00:00' }]);
});

test('el proveedor solo acepta HTTPS o el bucle local habilitado por el servidor', () => {
  const env = { ADAM_AI_PROVIDER: 'compatible', ADAM_AI_MODEL: 'qwen', ADAM_AI_BASE_URL: 'http://127.0.0.1:11505/v1' };
  assert.equal(resolveProvider(key => env[key]), null);
  env.ADAM_AI_ALLOW_LOCALHOST = 'true';
  assert.equal(resolveProvider(key => env[key]).url, 'http://127.0.0.1:11505/v1/chat/completions');
  env.ADAM_AI_BASE_URL = 'https://admin:password@model.example/v1';
  assert.equal(resolveProvider(key => env[key]), null);
});

test('Workers AI exige credenciales y usa la API oficial sin permitir desviar la clave', () => {
  const env = { ADAM_AI_PROVIDER: 'cloudflare', ADAM_AI_CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), ADAM_AI_BASE_URL: 'https://otro-servidor.example/v1' };
  assert.equal(resolveProvider(key => env[key]), null);
  env.ADAM_AI_API_KEY = 'credencial-de-prueba';
  const provider = resolveProvider(key => env[key]);
  assert.equal(provider.model, '@cf/google/gemma-4-26b-a4b-it');
  assert.equal(provider.images, true);
  assert.equal(provider.url, `https://api.cloudflare.com/client/v4/accounts/${'a'.repeat(32)}/ai/v1/chat/completions`);
  env.ADAM_AI_CLOUDFLARE_ACCOUNT_ID = '../fuera';
  assert.equal(resolveProvider(key => env[key]), null);
});

test('la configuración local dirige únicamente adam-chat al servidor de esta computadora', async () => {
  const project = 'https://supabase.example';
  const incoming = [];
  const send = localChatFetch(project, async (input, options) => {
    incoming.push(new Request(input, options));
    return new Response(null, { status: 204 });
  });
  const headers = { Authorization: 'Bearer jwt-de-prueba' };
  const body = JSON.stringify({ messageId: 'consulta' });
  await send(new Request(`${project}/functions/v1/adam-chat`, { method: 'POST', headers, body }));
  await send(`${project}/auth/v1/user`, { headers });
  await send(`${project}/rest/v1/adam_study_memory`, { headers });
  await send(`${project}/functions/v1/adam-qr`, { headers });
  await send('https://otro.example/functions/v1/adam-chat', { headers });
  assert.deepEqual(incoming.map(request => request.url), [localChatEndpoint, `${project}/auth/v1/user`,
    `${project}/rest/v1/adam_study_memory`, `${project}/functions/v1/adam-qr`, 'https://otro.example/functions/v1/adam-chat']);
  assert.equal(incoming[0].headers.get('authorization'), headers.Authorization);
  assert.equal(incoming[0].redirect, 'error');
  assert.equal(await incoming[0].text(), body);
});

test('Core enlaza acciones relacionadas y elimina campos añadidos por el modelo', () => {
  assert.equal(wantsCore('¿Puedes crear un curso de álgebra?'), true);
  assert.equal(wantsCore('¿Puedes crear un plan de estudio con mis tareas?'), false);
  assert.equal(wantsCore('Explícame cómo organizar mis tareas.'), false);
  assert.equal(wantsCore('Ayúdame a priorizar mis tareas.'), false);
  assert.equal(wantsCore('Resuelve mi tarea: calcula el promedio de 14, 17 y 20.'), false);
  assert.equal(wantsCore('Crea un ejercicio de práctica para mi curso de cálculo.'), false);
  assert.equal(wantsCore('Agrega en Cálculo la tarea Guía para el 20 de diciembre.'), true);
  assert.equal(wantsCore('Dime mi promedio actual del curso Cálculo.'), true);
  const suggested = parseCorePlan(JSON.stringify({ actions: [
    { entity: 'course', operation: 'create', target: 'Cálculo', fields: { teacher: 'Supuesto', units: 5, favorite: true } },
    { entity: 'task', operation: 'create', target: 'Guía', fields: { due: '2030-12-20', priority: 'Alta' } },
  ] })).actions;
  const grounded = groundCorePlan(suggested, 'Crea el curso Cálculo y en ese curso agrega la tarea Guía para el 20 de diciembre de 2030 con prioridad Alta.');
  assert.deepEqual(grounded[0].fields, { name: 'Cálculo' });
  assert.equal(grounded[1].course, 'Cálculo');
  assert.equal(grounded[1].fields.title, 'Guía');
  const [change] = groundCorePlan([{ entity: 'task', operation: 'update', target: 'Guía', course: 'Guía', fields: { due: '23/12/2030' } }],
    'Completa la tarea Guía y cambia su fecha al 23 de diciembre de 2030.');
  assert.equal(change.course, undefined);
  assert.equal(change.fields.status, 'Completada');
  assert.equal(change.fields.due, '2030-12-23');
  assert.deepEqual(groundCorePlan([{ entity: 'course', operation: 'average', target: 'Cálculo' }], 'Calcula mi promedio actual del curso Cálculo.'),
    [{ entity: 'grade', operation: 'average', course: 'Cálculo' }]);
  assert.deepEqual(parseCorePlan('{"actions":[{"entity":"sql","operation":"delete"}]}').actions, []);
});

test('el análisis del alumno prioriza entregas y usa las notas de su curso sin invocar un modelo', () => {
  const data = {
    profile: { passingGrade: 12 },
    courses: [{ id: 'a', name: 'Matemática Discreta' }, { id: 'b', name: 'Arquitectura' }],
    tasks: [
      { courseId: 'a', title: 'Falta entregar', due: '2026-12-04', priority: 'Media', status: 'Pendiente' },
      { courseId: 'a', title: 'Entrega de mañana', due: '2026-12-06', priority: 'Alta', status: 'En progreso' },
      { courseId: 'a', title: 'Tarea terminada', due: '2026-12-03', priority: 'Alta', status: 'Completada' },
      { courseId: 'b', title: 'Proyecto de otro curso', due: '2026-12-02', priority: 'Alta', status: 'Pendiente' },
    ],
    events: [
      { courseId: 'a', title: 'Parcial de Discreta', date: '2026-12-09', time: '10:00', type: 'Examen' },
      { courseId: 'a', title: 'Examen pasado', date: '2026-12-01', time: '08:00', type: 'Examen' },
    ],
    grades: [{ courseId: 'a', score: 15, weight: 40 }, { courseId: 'a', score: 13, weight: 20 }],
  };
  const tasks = studentDataAnswer(data, 'Ayúdame a priorizar mis tareas', 'a', '2026-12-05');
  assert.match(tasks, /^Empieza por Falta entregar/);
  assert.doesNotMatch(tasks, /otro curso|terminada/);
  assert.match(studentDataAnswer(data, '¿Qué exámenes tengo?', 'a', '2026-12-05'), /Parcial de Discreta/);
  assert.doesNotMatch(studentDataAnswer(data, '¿Qué exámenes tengo?', 'a', '2026-12-05'), /Examen pasado/);
  assert.match(studentDataAnswer(data, '¿Qué nota necesito en Matemática Discreta?', undefined, '2026-12-05'), /Necesitas 8[,.]5\/20/);
  assert.match(studentDataAnswer(data, '¿Cuál es mi nota en Arquitectura?', 'a'), /El contexto actual es Matemática Discreta/);
  assert.equal(studentDataAnswer(data, 'Resuelve mi tarea sobre promedio de tres números', 'a'), null);
});
test('extrae texto de Word, celdas de Excel y bloquea archivos Office inválidos', () => {
  const [word, excel] = validateAttachments(officeFiles(), undefined, { documents: true, pdf: true, images: false });
  assert.match(officeText(Buffer.from(word.data, 'base64'), word.format, 2000).text, /Faro Esmeralda & Equipo Norte/);
  const sheet = officeText(Buffer.from(excel.data, 'base64'), excel.format, 2000).text;
  assert.match(sheet, /Hoja «Abastos»/);
  assert.match(sheet, /A1: Presupuesto \| B1: 4821 \| C1: \[sin valor guardado\]/);
  assert.throws(() => officeText(Buffer.from('No es un ZIP'), 'docx', 100), /No se pudo leer/);
  const xml = '<!DOCTYPE document [<!ENTITY private SYSTEM "file:///secret">]><document><p><t>&private;</t></p></document>';
  assert.throws(() => officeText(zipSync({ 'word/document.xml': strToU8(xml) }), 'docx', 100), /No se pudo leer/);
  assert.throws(() => validateAttachments([word], undefined, { documents: false, pdf: true, images: false }), /no está habilitado/);
  assert.throws(() => validateAttachments([word, word, word, word, word], undefined, { documents: true, pdf: true, images: false }), /hasta 4/);
});

test('extrae el texto de PowerPoint en el orden definido por la presentación', () => {
  const slide = text => strToU8(`<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`);
  const content = zipSync({
    'ppt/presentation.xml': strToU8('<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="257" r:id="segundo"/><p:sldId id="256" r:id="primero"/></p:sldIdLst></p:presentation>'),
    'ppt/_rels/presentation.xml.rels': strToU8('<Relationships><Relationship Id="primero" Target="slides/slide1.xml"/><Relationship Id="segundo" Target="slides/slide2.xml"/></Relationships>'),
    'ppt/slides/slide1.xml': slide('Conclusión'),
    'ppt/slides/slide2.xml': slide('Introducción'),
  });
  assert.equal(officeText(content, 'pptx', 2000).text, 'Diapositiva 1\nIntroducción\n\nDiapositiva 2\nConclusión');
});
