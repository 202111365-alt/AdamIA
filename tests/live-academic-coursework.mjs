import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';

const env = process.env;
const project = 'https://ifsckqkuejbgtrjscugh.supabase.co';
const app = 'http://127.0.0.1:5173';
const className = 'Demo · Arquitectura y Evolución de Software';
assert.equal(env.VITE_SUPABASE_URL, project);
assert.equal(env.ADAM_DEMO_APROBADA, 'true', 'Ejecuta el recorrido solo después de la autorización, respaldo y siembra.');

const teacher = { email: env.DOCENTE_CORREO, password: env.DOCENTE_CONTRASENA };
const student = { email: env.ALUMNO_05_CORREO, password: env.ALUMNO_05_CONTRASENA };
const classmate = { email: env.ALUMNO_06_CORREO, password: env.ALUMNO_06_CONTRASENA };
assert.ok([teacher, student, classmate].every(({ email, password }) => email && password), 'Faltan accesos sintéticos en los archivos locales.');
const date = day => new Date(Date.parse(new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date())) + day * 86400000).toISOString().slice(0, 10);
const stamp = crypto.randomUUID().slice(0, 8);
const task = `Tarea · Patrones · Demo ${stamp}`;
const exam = `Examen · Patrones · Demo ${stamp}`;

function read(result, label) {
  if (result.error) throw new Error(`${label} · ${result.error.code || result.error.status || 'fallo'}`);
  return result.data;
}

async function connect(account) {
  const db = createClient(project, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  read(await db.auth.signInWithPassword(account), 'Verificar acceso real con contraseña');
  return db;
}

const [docDb, studentDb, peerDb] = await Promise.all([connect(teacher), connect(student), connect(classmate)]);
const course = read(await docDb.from('adam_classes').select('id').eq('name', className).single(), 'Leer curso de demostración');
const enrollment = read(await studentDb.from('adam_courses').select('id').eq('academic_class_id', course.id).single(), 'Leer matrícula estudiantil');
const roster = read(await docDb.from('adam_teacher_records').select('id,name,email').eq('academic_class_id', course.id), 'Leer padrón real');
assert.equal(roster.length, 15);
const record = roster.find(item => item.email === student.email);
assert.ok(record);
const health = await fetch('http://127.0.0.1:54323/functions/v1/adam-chat', { headers: { Origin: app } });
assert.equal((await health.json()).privateInput, true, 'Inicia Deno y el modelo local con los permisos de contexto.');

const browser = await chromium.launch({ executablePath: env.ADAM_TEST_CHROMIUM });
const errors = [];
async function signIn(account, route) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(app + route);
  await page.getByLabel('Correo institucional').fill(account.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  return page;
}

try {
  const doc = await signIn(teacher, '/docente/acceso');
  await doc.getByRole('link', { name: 'Gestión académica', exact: true }).click();
  await doc.getByLabel('Curso compartido').selectOption(course.id);
  await doc.getByRole('heading', { name: 'Matrícula · 15' }).waitFor();
  async function publish(kind, title) {
    await doc.getByRole('button', { name: 'Nueva publicación' }).click();
    await doc.getByLabel('Tipo de publicación').selectOption(kind);
    await doc.getByLabel('Título de publicación').fill(title);
    await doc.getByLabel('Descripción').fill('Actividad sintética para revisar los patrones de diseño.');
    await doc.getByLabel(kind === 'task' ? 'Fecha de entrega' : 'Fecha de examen').fill(date(1));
    if (kind === 'exam') await doc.getByLabel('Hora del examen').fill('18:00');
    await doc.getByRole('button', { name: 'Publicar', exact: true }).click();
    await doc.getByText('Publicación creada.', { exact: true }).waitFor();
  }
  await publish('task', task);
  await publish('exam', exam);
  const alum = await signIn(student, '/tareas');
  await alum.getByText(task, { exact: true }).waitFor();
  await alum.goto(`${app}/calendario?fecha=${date(1)}`);
  await alum.getByRole('button', { name: new RegExp(task) }).first().click();
  const event = alum.getByRole('dialog', { name: task });
  await event.getByText(/Publicación docente/).waitFor();
  assert.equal(await event.getByRole('button', { name: 'Eliminar evento' }).count(), 0);

  const assessments = read(await docDb.from('adam_assessments').select('id,title').eq('academic_class_id', course.id), 'Leer evaluaciones');
  const practical = 'Práctica de patrones · Demo';
  for (const [name, weight] of [[practical, 40], ['Proyecto · Demo', 60]]) {
    if (assessments.some(item => item.title === name)) continue;
    if (!await doc.getByLabel('Nombre de la evaluación').isVisible()) await doc.getByText('Nueva evaluación', { exact: true }).click();
    await doc.getByLabel('Nombre de la evaluación').fill(name);
    await doc.getByLabel('Ponderación (%)').fill(String(weight));
    await doc.getByRole('button', { name: 'Crear evaluación', exact: true }).click();
    await doc.getByText('Evaluación registrada.', { exact: true }).waitFor();
  }
  await doc.getByLabel('Alumno a calificar').selectOption(record.id);
  await doc.getByLabel('Evaluación', { exact: true }).selectOption({ label: `${practical} · 40 %` });
  await doc.getByLabel('Nota sobre 20').fill('8');
  await doc.getByRole('button', { name: 'Guardar calificación' }).click();
  await doc.getByText('Calificación guardada.', { exact: true }).waitFor();
  await alum.goto(`${app}/notas?curso=${enrollment.id}`);
  await alum.getByRole('row', { name: new RegExp(practical) }).getByText('8/20', { exact: true }).waitFor();
  assert.deepEqual(read(await peerDb.from('adam_grades').select('id').eq('course_id', enrollment.id), 'Comprobar aislamiento entre alumnos'), []);
  await alum.screenshot({ path: '.playwright-mcp/adamia-nota-real.png' });

  await alum.goto(`${app}/asistente?curso=${enrollment.id}`);
  await alum.getByText('IA habilitada', { exact: true }).waitFor();
  await alum.getByLabel('Tu pregunta').fill(`Analiza mis calificaciones y crea un plan de estudio. Mi disponibilidad para el plan es ${date(1)} 18:00–20:00.`);
  await alum.getByRole('button', { name: 'Enviar consulta' }).click();
  await alum.getByText('Ver ejecución de agentes', { exact: true }).click();
  const trace = alum.locator('.agent-execution');
  await trace.getByText('Agente de seguimiento', { exact: true }).waitFor();
  assert.equal(await trace.getByText(/Decisión válida/).count(), 2);
  await alum.getByText(/8\/20 con 40 % evaluado/).waitFor();
  await alum.screenshot({ path: '.playwright-mcp/adamia-agentes-datos-docentes.png' });
  const readStudy = async () => read(await studentDb.from('adam_events').select('id').eq('type', 'Estudio').eq('course_id', enrollment.id), 'Leer agenda personal').length;
  const before = await readStudy();
  await alum.getByRole('button', { name: 'Revisar y confirmar' }).click();
  assert.equal(await readStudy(), before);
  await alum.getByRole('button', { name: 'Aplicar cambio' }).click();
  await alum.getByText('Cambio aplicado.', { exact: true }).waitFor();
  assert.equal(await readStudy(), before + 1);
  await alum.reload();
  await alum.getByText('Ver ejecución de agentes', { exact: true }).click();
  await alum.locator('.agent-execution').getByText('Agente de seguimiento', { exact: true }).waitFor();
  await alum.goto(`${app}/calendario?fecha=${date(1)}`);
  await alum.getByRole('button', { name: /Estudio 19:00/ }).first().waitFor();
  await doc.getByRole('button', { name: `Eliminar ${task}`, exact: true }).click();
  await doc.getByRole('button', { name: 'Eliminar publicación', exact: true }).click();
  await doc.getByText('Publicación eliminada.', { exact: true }).waitFor();
  await alum.reload();
  await alum.getByRole('heading', { name: 'Calendario académico' }).waitFor();
  assert.equal(await alum.getByRole('button', { name: new RegExp(task) }).count(), 0);
  assert.deepEqual(errors, []);
  console.log('Dos sesiones reales: matrícula, publicación, nota de 08, aislamiento y plan confirmado con inferencias y traza persistida.');
} finally { await browser.close(); }
