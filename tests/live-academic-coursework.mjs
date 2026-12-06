import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { activeEnrollments, demoAccounts, read } from '../supabase/fixtures/seed-sustentacion.mjs';

const app = 'http://127.0.0.1:5173';
const className = 'Modelado y documentación de sistemas · Demo';
const env = process.env;
assert.equal(env.ADAM_DEMO_APROBADA, 'true', 'Este recorrido escribe solamente en el curso sintético de validación.');
const { teacher, student, secondTeacher, peer } = await demoAccounts();
const docDb = teacher.db;
const studentDb = student.db;
const date = offset => {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());
  return new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
};
const task = 'Ejercicio de agenda · ' + crypto.randomUUID().slice(0, 8);
const assignment = 'Ficha de revisión del modelo';
const exam = 'Examen de modelado de sistemas';
const announcement = 'Criterios para el modelo del sistema';
const material = 'Lectura de referencia para documentar el sistema';
const recommendation = 'Compara el diagrama inicial con la versión revisada y justifica dos decisiones de diseño.';
const attendance = [{ sessions: 10, absences: 3, late: 1 }, { sessions: 10, absences: 1, late: 0 }];
const credentials = [student, peer];
const evaluations = [
  { title: 'Borrador del modelo', weight: 25, assessed_on: date(-18), scores: [7, 16] },
  { title: 'Modelo revisado', weight: 35, assessed_on: date(-7), scores: [12, 18] },
  { title: 'Proyecto de documentación', weight: 40, assessed_on: date(7), scores: [] },
];

const browser = await chromium.launch({ executablePath: env.ADAM_TEST_CHROMIUM, chromiumSandbox: true });
const errors = [];
let testTaskId;
const closeModal = page => page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
async function signIn(account, route) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.name));
  await page.goto(app + route);
  await page.getByLabel('Correo institucional').fill(account.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  return page;
}

try {
  const doc = await signIn(teacher, '/docente/acceso');
  await doc.getByRole('link', { name: 'Gestión académica', exact: true }).click();
  await doc.getByLabel('Curso compartido').waitFor();
  const findClass = async () => {
    return read(await docDb.from('adam_classes').select('id').eq('teacher_id', teacher.user.id)
      .eq('name', className).maybeSingle(), 'Buscar el curso sintético');
  };
  let course = await findClass();
  if (!course) {
    for (const account of credentials) assert.ok((await activeEnrollments(account)).length < 6, 'Límite de matrículas alcanzado.');
    await doc.getByText('Crear curso compartido', { exact: true }).click();
    await doc.getByLabel('Nombre y sección del curso').fill(className);
    await doc.getByRole('button', { name: 'Crear curso', exact: true }).click();
    await doc.getByRole('option', { name: className }).waitFor({ state: 'attached' });
    course = await findClass();
  }
  await doc.getByLabel('Curso compartido').selectOption(course.id);
  await doc.getByRole('heading', { name: 'Publicaciones del curso' }).waitFor();
  const getRoster = async () => {
    return read(await docDb.from('adam_teacher_records').select('id,name,email,sessions,absences,late,grade')
      .eq('academic_class_id', course.id), 'Leer el padrón sintético');
  };
  const existing = await getRoster();
  assert.ok(existing.every(row => credentials.some(account => account.email === row.email)), 'El curso contiene una cuenta ajena al padrón sintético.');
  for (const [index, account] of credentials.entries()) {
    if (existing.some(row => row.email === account.email)) continue;
    assert.ok((await activeEnrollments(account)).length < 6);
    if (!await doc.getByLabel('Nombre del estudiante').isVisible()) await doc.getByText('Matricular estudiante', { exact: true }).click();
    await doc.getByLabel('Nombre del estudiante').fill(index === 0 ? 'Estudiante Demo' : 'Estudiante Expo');
    await doc.getByLabel('Correo del estudiante').fill(account.email);
    await doc.getByRole('button', { name: 'Matricular', exact: true }).click();
    await doc.getByText('Matrícula registrada.', { exact: true }).waitFor();
  }
  await doc.getByRole('heading', { name: 'Matrícula · 2' }).waitFor();
  const roster = await getRoster();
  const records = credentials.map(account => roster.find(row => row.email === account.email));
  const enrollments = await Promise.all(credentials.map(async account => (await activeEnrollments(account))
    .find(row => row.academic_class_id === course.id)));
  assert.ok(enrollments.every(Boolean));
  const [enrollment] = enrollments;
  const alum = await signIn(student, `/notas?curso=${enrollment.id}`);
  await alum.getByRole('heading', { name: 'Calificaciones', exact: true }).waitFor();
  assert.equal(await alum.locator('#grades-course').inputValue(), enrollment.id);
  console.log('Sesiones independientes, curso y dos matrículas verificados.');

  const saveScore = async (record, evaluation, score) => {
    await doc.getByLabel('Alumno a calificar').selectOption(record.id);
    await doc.getByLabel('Evaluación', { exact: true }).selectOption(evaluation.id);
    await doc.getByLabel('Nota sobre 20').fill(String(score));
    await doc.getByRole('button', { name: 'Guardar calificación' }).click();
    await doc.getByText('Calificación guardada.', { exact: true }).waitFor();
  };
  const persistedScores = read(await docDb.rpc('adam_scores_for_teacher', { requested_class: course.id }), 'Leer notas iniciales');
  const previousEvaluations = read(await docDb.from('adam_assessments').select('id,title,weight').eq('academic_class_id', course.id), 'Leer evaluaciones iniciales');
  assert.ok(previousEvaluations.every(row => evaluations.some(evaluation => row.title === evaluation.title && Number(row.weight) === evaluation.weight)));
  for (const [index, { title, weight, assessed_on, scores }] of evaluations.entries()) {
    let evaluation = previousEvaluations.find(row => row.title === title);
    if (!evaluation) {
      if (!await doc.getByLabel('Nombre de la evaluación').isVisible()) await doc.getByText('Nueva evaluación', { exact: true }).click();
      await doc.getByLabel('Nombre de la evaluación').fill(title);
      await doc.getByLabel('Ponderación (%)').fill(String(weight));
      await doc.getByLabel('Fecha de evaluación').fill(assessed_on);
      await doc.getByRole('button', { name: 'Crear evaluación', exact: true }).click();
      await doc.getByText('Evaluación registrada.', { exact: true }).waitFor();
      evaluation = read(await docDb.from('adam_assessments').select('id').eq('academic_class_id', course.id).eq('title', title).single(), 'Verificar evaluación creada');
    }
    for (const [studentIndex, score] of scores.entries()) {
      const record = records[studentIndex];
      if (persistedScores.some(row => row.record_id === record.id && row.assessment_id === evaluation.id)) continue;
      if (index === 0 && studentIndex === 0) {
        await saveScore(record, evaluation, score - 1);
        await alum.getByRole('row', { name: new RegExp(title) }).getByText(`${score - 1}/20`, { exact: true }).waitFor();
      }
      await saveScore(record, evaluation, score);
    }
  }
  const grades = read(await studentDb.from('adam_grades').select('id,score,weight').eq('course_id', enrollment.id), 'Leer notas persistidas');
  const weight = grades.reduce((sum, grade) => sum + Number(grade.weight), 0);
  const average = grades.reduce((sum, grade) => sum + Number(grade.score) * Number(grade.weight), 0) / weight;
  const formatted = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(average);
  await alum.reload();
  await alum.locator('.grade-overview').getByText(formatted + '/20', { exact: true }).waitFor();
  await alum.getByRole('row', { name: /Proyecto de documentación/ }).getByText('Pendiente', { exact: true }).waitFor();
  assert.equal(await alum.getByText(/Simulador de aprobación/).count(), 0);
  console.log('Evaluaciones y promedio persistido: ' + formatted + '/20.');

  const hiddenGrades = await peer.db.from('adam_grades').select('id').eq('course_id', enrollment.id);
  assert.deepEqual(read(hiddenGrades, 'Aislamiento de notas entre alumnos'), []);
  const hiddenRoster = await secondTeacher.db.from('adam_teacher_records').select('id').eq('academic_class_id', course.id);
  assert.deepEqual(read(hiddenRoster, 'Aislamiento entre docentes'), []);
  const forbidden = await studentDb.rpc('adam_save_assessment_score', { requested_assessment: crypto.randomUUID(), requested_record: records[0].id, requested_score: 8 });
  assert.equal(forbidden.error?.code, '42501');

  const publish = async (kind, title, description, due, time, url) => {
    await doc.getByRole('button', { name: 'Nueva publicación' }).click();
    await doc.getByLabel('Tipo de publicación').selectOption(kind);
    await doc.getByLabel('Título de publicación').fill(title);
    await doc.getByLabel('Descripción').fill(description);
    if (due) await doc.getByLabel(kind === 'task' ? 'Fecha de entrega' : 'Fecha de examen').fill(due);
    if (time) await doc.getByLabel('Hora del examen').fill(time);
    if (url) await doc.getByLabel('Enlace al material').fill(url);
    await doc.getByRole('button', { name: 'Publicar', exact: true }).click();
    await doc.getByText('Publicación creada.', { exact: true }).waitFor();
  };

  const posts = read(await docDb.from('adam_class_posts').select('id,kind,title,due_on,starts_at').eq('academic_class_id', course.id), 'Leer publicaciones');
  const source = read(await docDb.from('adam_class_posts').select('url').eq('kind', 'material').not('url', 'is', null)
    .neq('academic_class_id', course.id).limit(1).single(), 'Leer material de referencia ya compartido');
  if (!posts.some(row => row.title === material)) await publish('material', material, 'Revisa cómo documentar pruebas para respaldar los cambios del modelo.', undefined, undefined, source.url);
  if (!posts.some(row => row.title === announcement)) await publish('announcement', announcement, 'Incluye los supuestos del modelo y los cambios aplicados a partir de la revisión.');
  if (!posts.some(row => row.title === exam)) await publish('exam', exam, 'Revisión de decisiones y trazabilidad entre requisitos y componentes.', date(4), '18:00');
  if (!posts.some(row => row.title === assignment)) await publish('task', assignment, 'Anota los cambios, sus motivos y las pruebas que los respaldan.', date(5));
  await publish('task', task, 'Revisa las relaciones del modelo e identifica dos riesgos.', date(1));
  testTaskId = read(await docDb.from('adam_class_posts').select('id').eq('academic_class_id', course.id).eq('title', task).single(), 'Identificar la tarea creada para la prueba').id;
  await alum.goto(app + '/tareas');
  await alum.getByText(task, { exact: true }).waitFor();
  await alum.goto(app + `/calendario?fecha=${date(1)}`);
  await alum.getByRole('button', { name: new RegExp(task) }).first().click();
  const event = alum.getByRole('dialog', { name: task });
  await event.getByText(/Publicación docente/).waitFor();
  assert.equal(await event.getByRole('button', { name: 'Eliminar evento' }).count(), 0);
  const oldTaskDate = await event.locator('p').first().innerText();
  await doc.getByRole('button', { name: 'Editar ' + task, exact: true }).click();
  await doc.getByLabel('Fecha de entrega').fill(date(2));
  await doc.getByRole('button', { name: 'Guardar publicación', exact: true }).click();
  await doc.getByText('Publicación actualizada.', { exact: true }).waitFor();
  await event.locator('p').first().filter({ hasNotText: oldTaskDate }).waitFor();
  await closeModal(alum);
  const taskRow = read(await docDb.from('adam_class_posts').select('id,due_on').eq('academic_class_id', course.id).eq('title', task).single(), 'Confirmar la fecha editada');
  assert.equal(taskRow.due_on, date(2));
  const studentDeletion = await studentDb.from('adam_class_posts').delete().eq('id', taskRow.id).select('id');
  assert.deepEqual(read(studentDeletion, 'El estudiante no puede borrar una publicación docente'), []);
  await doc.getByRole('button', { name: 'Eliminar ' + task, exact: true }).click();
  await doc.getByRole('button', { name: 'Eliminar publicación', exact: true }).click();
  await doc.getByText('Publicación eliminada.', { exact: true }).waitFor();
  testTaskId = undefined;
  await alum.getByRole('button', { name: new RegExp(task) }).first().waitFor({ state: 'hidden' });
  console.log('Tarea publicada, reprogramada y eliminada en el calendario sin recargar.');

  await doc.getByRole('button', { name: 'Editar ' + exam, exact: true }).click();
  const examDate = await doc.getByLabel('Fecha de examen').inputValue();
  const examHour = await doc.getByLabel('Hora del examen').inputValue();
  const revisedHour = examHour === '18:00' ? '18:30' : '18:00';
  await doc.getByLabel('Hora del examen').fill(revisedHour);
  await doc.getByRole('button', { name: 'Guardar publicación', exact: true }).click();
  await doc.getByText('Publicación actualizada.', { exact: true }).waitFor();
  await alum.goto(app + '/calendario?fecha=' + examDate);
  await alum.getByRole('button', { name: new RegExp(revisedHour + ' · ' + exam) }).waitFor();
  await alum.getByRole('button', { name: 'Agregar evento' }).click();
  await alum.getByLabel('Título', { exact: true }).fill('Evento con cruce');
  await alum.getByLabel('Hora', { exact: true }).fill(revisedHour);
  await alum.getByText('Este horario coincide con «' + exam + '». Elige otra hora para guardar.').waitFor();
  assert.ok(await alum.getByRole('button', { name: 'Guardar evento' }).isDisabled());

  const adviceRows = read(await studentDb.rpc('adam_recommendations_for_student'), 'Leer las recomendaciones privadas');
  if (!adviceRows.some(row => row.course_id === enrollment.id && row.advice === recommendation)) {
    await doc.getByLabel('Destinatario').selectOption(records[0].id);
    await doc.getByLabel('Recomendación', { exact: true }).fill(recommendation);
    await doc.getByRole('button', { name: 'Compartir recomendación' }).click();
    await doc.getByText('Recomendación compartida.', { exact: true }).waitFor();
  }
  const detailLinks = [];
  for (const [index, record] of records.entries()) {
    await doc.getByRole('link', { name: 'Gestión académica', exact: true }).click();
    await doc.getByLabel('Curso compartido').selectOption(course.id);
    const link = doc.getByRole('link', { name: record.name, exact: true });
    detailLinks.push(await link.getAttribute('href'));
    await link.click();
    await doc.getByRole('heading', { name: 'Historial de evaluaciones' }).waitFor();
    await doc.getByRole('row', { name: /Modelo revisado/ }).getByText(evaluations[1].scores[index] + '/20', { exact: true }).waitFor();
    if (!record.sessions) {
      const values = attendance[index];
      await doc.getByRole('button', { name: 'Actualizar datos' }).click();
      await doc.getByLabel('Clases dictadas').fill(String(values.sessions));
      await doc.getByLabel('Faltas', { exact: true }).fill(String(values.absences));
      await doc.getByLabel('Tardanzas', { exact: true }).fill(String(values.late));
      await doc.getByRole('button', { name: 'Guardar y analizar' }).click();
      await doc.getByText(/Cambios guardados/).waitFor();
    }
  }
  await doc.goto(app + detailLinks[0]);
  await doc.getByText('Riesgo alto', { exact: true }).waitFor();
  const followup = 'Revisión de decisiones del modelo con el estudiante.';
  if (await doc.getByText(followup, { exact: true }).count() === 0) {
    await doc.getByLabel('Comentario del profesor').fill(followup);
    await doc.getByLabel('Acción de apoyo').fill('Revisar la relación entre requisitos y componentes.');
    await doc.getByRole('button', { name: 'Guardar seguimiento' }).click();
    await doc.getByText(followup, { exact: true }).waitFor();
  }
  await doc.reload();
  await doc.getByText(followup, { exact: true }).waitFor();
  await alum.goto(app + '/cursos/' + enrollment.id);
  await alum.getByText(/Asistencia: 70 %/).waitFor();
  await alum.getByText(announcement, { exact: true }).waitFor();
  await alum.getByText(material, { exact: true }).waitFor();
  assert.equal(await alum.getByRole('link', { name: 'Abrir material' }).getAttribute('href'), source.url);
  await alum.getByText(recommendation, { exact: true }).waitFor();
  for (const width of [1440, 768, 390]) {
    await alum.setViewportSize({ width, height: 900 });
    await alum.goto(app + `/notas?curso=${enrollment.id}`);
    await alum.getByRole('row', { name: /Modelo revisado/ }).waitFor();
    assert.ok(await alum.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await alum.screenshot({ path: `.playwright-mcp/adamia-cierre-notas-${width}.png` });
    await doc.setViewportSize({ width, height: 900 });
    assert.ok(await doc.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await doc.screenshot({ path: `.playwright-mcp/adamia-cierre-docente-${width}.png` });
  }
  console.log('Gestión real verificada: matrículas, evaluaciones, promedio, calendario, asistencia, material, anuncio, recomendación, seguimiento y aislamiento.');

  await doc.setViewportSize({ width: 1280, height: 900 });
  await doc.getByRole('link', { name: 'Asistente IA', exact: true }).click();
  await doc.getByLabel('Curso del asistente').selectOption({ label: className });
  await doc.getByLabel('Tu consulta al asistente docente').fill('¿Qué estudiantes necesitan apoyo en este curso?');
  await doc.getByRole('button', { name: 'Enviar consulta' }).click();
  await doc.locator('.teacher-ai-message.assistant').filter({ hasText: records[0].name }).waitFor();
  console.log('Asistente docente consultado con el padrón real del curso sintético.');

  const health = await fetch('http://127.0.0.1:54323/functions/v1/adam-chat', { headers: { Origin: app } });
  assert.equal((await health.json()).privateInput, true, 'Inicia Deno y Qwen local con el permiso de contexto.');
  await alum.setViewportSize({ width: 1280, height: 900 });
  await alum.goto(app + `/asistente?curso=${enrollment.id}`);
  await alum.getByText('IA habilitada', { exact: true }).waitFor();
  await alum.getByLabel('Tu pregunta').fill(`Analiza mis calificaciones y crea un plan de estudio. Mi disponibilidad para el plan es ${date(3)} 20:00–22:00 y ${date(4)} 20:00–22:00.`);
  await alum.getByRole('button', { name: 'Enviar consulta' }).click();
  await alum.getByText('Ver ejecución de agentes', { exact: true }).last().click({ timeout: 120000 });
  const trace = alum.locator('.agent-execution').last();
  assert.equal(await trace.locator('.agent-execution-steps > li').count(), 6);
  assert.equal(await trace.getByText(/Decisión válida/).count(), 2);
  const traces = await trace.getByText(/qwen.*tokens/i).allTextContents();
  assert.equal(traces.length, 3);
  console.log('Qwen y Core: ' + traces.join(' | '));
  await alum.screenshot({ path: '.playwright-mcp/adamia-cierre-agentes.png' });
  const studyEvents = async () => read(await studentDb.from('adam_events').select('id,title,date')
    .eq('type', 'Estudio').eq('course_id', enrollment.id), 'Leer plan persistido');
  const before = new Set((await studyEvents()).map(row => row.id));
  await alum.getByRole('button', { name: 'Revisar y confirmar' }).last().click();
  assert.deepEqual(new Set((await studyEvents()).map(row => row.id)), before);
  await alum.getByRole('button', { name: 'Aplicar cambio' }).click();
  await alum.getByText('Cambio aplicado.', { exact: true }).last().waitFor();
  const planned = (await studyEvents()).find(row => !before.has(row.id));
  assert.ok(planned, 'La confirmación debe crear al menos un evento de estudio.');
  await alum.reload();
  await alum.getByText('Ver ejecución de agentes', { exact: true }).last().click();
  await alum.locator('.agent-execution').last().getByText('Agente de seguimiento', { exact: true }).waitFor();
  assert.equal(await alum.getByRole('button', { name: 'Revisar y confirmar' }).count(), 0);
  await alum.goto(app + '/calendario?fecha=' + planned.date);
  await alum.locator('.calendar-agenda').getByRole('button').filter({ hasText: planned.title }).click();
  await alum.getByRole('dialog').getByText(/\bAdamIA\b/).first().waitFor();
  assert.deepEqual(errors, []);
  console.log('Plan confirmado, persistente tras recarga y sin segunda confirmación.');
} finally {
  await browser.close();
  if (testTaskId) read(await docDb.from('adam_class_posts').delete().eq('id', testTaskId), 'Limpiar la tarea creada por esta ejecución');
}
