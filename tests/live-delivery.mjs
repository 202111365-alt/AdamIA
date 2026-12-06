import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { localChatEndpoint } from '../src/academic/chat-transport.ts';

const project = process.env.VITE_SUPABASE_URL;
const publishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const origin = 'https://adamia.vercel.app';
const hosted = `${project}/functions/v1`;
const auth = { persistSession: false, autoRefreshToken: false };
assert.equal(project, 'https://ifsckqkuejbgtrjscugh.supabase.co');
assert.ok(publishable && secret, 'Configura las claves de Supabase en los archivos de entorno locales.');
assert.equal(process.env.ADAM_QA_ALLOW_HOSTED_FIXTURES, 'true', 'La prueba crea cuentas y registros temporales en Supabase.');
const admin = createClient(project, secret, { auth });
const temporary = [];
const timings = new Map();
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());
const nextDate = days => new Date(Date.parse(today()) + days * 86400000).toISOString().slice(0, 10);

function read({ data, error }, operation) {
  if (error) throw new Error(`${operation} · ${error.code || error.status || 'error'}`);
  return data;
}

async function account(teacher = false) {
  const email = `adamia.qa.${crypto.randomUUID()}@urp.edu.pe`;
  const password = `${crypto.randomUUID()}aA9!`;
  const { user } = read(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Crear cuenta temporal');
  temporary.push(user.id);
  if (teacher) read(await admin.from('adam_teachers').insert({ user_id: user.id }), 'Asignar rol docente temporal');
  const db = createClient(project, publishable, { auth });
  const { session } = read(await db.auth.signInWithPassword({ email, password }), 'Verificar autenticación real');
  return { db, id: user.id, email, password, token: session.access_token };
}

async function edge(url, caller, body, requestOrigin = origin, method = body ? 'POST' : 'GET') {
  const response = await fetch(url, { method, headers: {
    Origin: requestOrigin, apikey: publishable, ...(caller && { Authorization: `Bearer ${caller.token}` }),
    ...(body && { 'Content-Type': 'application/json' }),
  }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(45000) });
  return { status: response.status, data: await response.json().catch(() => null) };
}

async function say(caller, text, label, thread = null, url = `${hosted}/adam-chat`) {
  const { messageId, threadId } = read(await caller.db.rpc('adam_add_message', { requested_thread: thread, message_text: text }), 'Guardar mensaje');
  const start = performance.now();
  const result = await edge(url, caller, { messageId }, url === localChatEndpoint ? 'http://127.0.0.1:5173' : origin);
  const wallMs = performance.now() - start;
  assert.equal(result.status, 200, `${label} · ${result.status} · ${result.data?.error ?? ''}`);
  assert.equal(result.data.saved, true);
  const answer = read(await caller.db.from('adam_messages').select('id,content,agent_execution').eq('thread_id', threadId)
    .eq('role', 'assistant').order('created_at', { ascending: false }).limit(1).single(), 'Leer traza persistida');
  const proposal = read(await caller.db.from('adam_chat_proposals').select('id, status, payload').eq('message_id', answer.id).maybeSingle(), 'Leer propuesta');
  const trace = answer.agent_execution;
  assert.ok(trace?.id && trace.durationMs >= 0);
  const samples = timings.get(label) ?? [];
  samples.push({ wallMs, coreMs: trace.durationMs });
  timings.set(label, samples);
  return { threadId, messageId, answer, trace, proposal };
}

async function seed(teacher, student) {
  const record = read(await teacher.db.from('adam_teacher_records').insert({
    name: 'Estudiante sintético', email: student.email, course: 'Cálculo QA', grade: 8, sessions: 10, absences: 4,
  }).select('id').single(), 'Asignar curso temporal');
  const course = read(await student.db.from('adam_courses').select('id').eq('name', 'Cálculo QA').single(), 'Leer curso asignado');
  read(await student.db.from('adam_preferences').upsert({ user_id: student.id, name: 'Cuenta QA', chat_academic: true }, { defaultToNull: false }), 'Guardar consentimiento');
  read(await student.db.from('adam_events').insert([
    { course_id: course.id, title: 'Ocupado QA', type: 'Clase', date: nextDate(1), time: '18:00' },
    { course_id: course.id, title: 'Examen QA', type: 'Examen', date: nextDate(2), time: '14:00' },
  ]), 'Crear calendario sintético');
  return { course, record };
}

const decide = async (caller, proposal) => read(await caller.db.rpc('adam_confirm_chat_change', { proposal_id: proposal.id, approve: true }), 'Confirmar propuesta');
const p95 = values => Number(values.sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1].toFixed(2));

async function verifyBrowser(student, teacher, localTrace) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ executablePath: process.env.ADAM_TEST_CHROMIUM });
  const pageErrors = [];
  try {
    async function signIn(base, route, caller) {
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(base + route);
      await page.getByLabel('Correo institucional').fill(caller.email);
      await page.getByLabel('Contraseña', { exact: true }).fill(caller.password);
      await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      return page;
    }
    const studentPage = await signIn(origin, '/acceso', student);
    await studentPage.getByRole('heading', { name: 'Hola, Cuenta QA.', exact: true }).waitFor();
    const teacherPage = await signIn(origin, '/docente/acceso', teacher);
    await teacherPage.getByRole('heading', { name: 'Inicio docente', exact: true }).waitFor();
    await teacherPage.getByRole('navigation', { name: 'Navegación docente', exact: true })
      .getByRole('link', { name: 'Seguimiento', exact: true }).click();
    await teacherPage.getByText('Seguimiento sintético', { exact: true }).waitFor();
    await teacherPage.reload();
    await teacherPage.getByText('Seguimiento sintético', { exact: true }).waitFor();

    if (localTrace) {
      const app = 'http://127.0.0.1:5173';
      const page = await signIn(app, `/asistente?chat=${localTrace.threadId}`, student);
      const checkTrace = async () => {
        await page.getByText('Ver ejecución de agentes', { exact: true }).click();
        const details = page.locator('.agent-execution');
        await details.getByText(localTrace.trace.id, { exact: true }).waitFor();
        await details.getByText('Agente de seguimiento', { exact: true }).waitFor();
        return details;
      };
      await checkTrace();
      await page.reload();
      const details = await checkTrace();
      await page.getByText('IA habilitada', { exact: true }).waitFor();
      for (const width of [1440, 768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await details.getByText('Agente explicador', { exact: true }).scrollIntoViewIfNeeded();
        await page.screenshot({ path: `.playwright-mcp/adamia-traza-real-${width}.png` });
      }
    }
    assert.deepEqual(pageErrors, []);
    console.log('Navegador real: acceso publicado de ambos roles, seguimiento tras recargar y visor local con traza persistida si se activó la inferencia.');
  } finally {
    await browser.close();
  }
}

try {
  const teacher = await account(true);
  const otherTeacher = await account(true);
  const student = await account();
  const otherStudent = await account();
  const { course, record } = await seed(teacher, student);
  await seed(teacher, otherStudent);
  const capability = await edge(`${hosted}/adam-chat`, student);
  assert.equal(capability.status, 200);
  assert.equal(capability.data.academicAgents, true);
  assert.equal((await edge(`${hosted}/adam-chat`, null, {}, origin)).status, 401);
  assert.equal((await edge(`${hosted}/adam-teacher-chat`, student)).status, 403);
  const teacherCapability = await edge(`${hosted}/adam-teacher-chat`, teacher);
  assert.equal(teacherCapability.status, 200);

  assert.deepEqual(read(await otherTeacher.db.from('adam_teacher_records').select('id').eq('id', record.id), 'Aislamiento de padrón'), []);
  const alert = read(await teacher.db.from('adam_teacher_alerts').select('id,status').eq('record_id', record.id).single(), 'Consultar alerta automática');
  assert.equal(alert.status, 'pendiente');
  const followup = { requested_alert: alert.id, comment_text: 'Seguimiento sintético', action_text: 'Tutoría', due_date: nextDate(3), next_status: 'en_seguimiento' };
  assert.equal((await otherTeacher.db.rpc('adam_teacher_add_followup', followup)).error?.code, '42501');
  read(await teacher.db.rpc('adam_teacher_add_followup', followup), 'Registrar seguimiento');
  assert.equal(read(await teacher.db.from('adam_teacher_alerts').select('status').eq('id', alert.id).single(), 'Recargar alerta').status, 'en_seguimiento');
  assert.equal(read(await teacher.db.from('adam_teacher_followups').select('id').eq('alert_id', alert.id), 'Recargar seguimiento').length, 1);
  assert.deepEqual(read(await otherTeacher.db.from('adam_teacher_followups').select('id').eq('alert_id', alert.id), 'Aislamiento de seguimientos'), []);
  assert.deepEqual(read(await otherStudent.db.from('adam_courses').select('id').eq('id', course.id), 'Aislamiento de cursos'), []);

  const diagnosis = 'Analiza mis calificaciones y detecta dificultades.';
  const plan = 'Crea un plan de estudio';
  const availability = `${nextDate(1)} 18:00–20:00`;
  const draft = await say(student, plan, 'alojado · pedir disponibilidad');
  assert.equal(draft.trace.status, 'needs_input');
  const result = await say(student, availability, 'alojado · plan con cruce', draft.threadId);
  assert.deepEqual(result.trace.steps.map(step => step.agent), ['core', 'data', 'detector', 'explainer', 'advisor', 'followup']);
  assert.deepEqual(result.proposal.payload.study_schedule, [{ date: nextDate(1), start: '19:00', end: '19:45' }]);
  assert.equal(result.proposal.status, 'pending');
  assert.deepEqual(read(await student.db.from('adam_tasks').select('id'), 'Tareas antes de confirmar'), []);
  assert.equal((await edge(`${hosted}/adam-chat`, otherStudent, { messageId: result.messageId })).status, 404);
  assert.equal((await edge(`${hosted}/adam-chat`, student, { messageId: result.messageId })).status, 409);
  assert.deepEqual(read(await otherStudent.db.from('adam_messages').select('id').eq('thread_id', result.threadId), 'Aislamiento de conversaciones y trazas'), []);
  assert.deepEqual(read(await otherStudent.db.from('adam_chat_proposals').select('id').eq('id', result.proposal.id), 'Aislamiento de propuestas'), []);
  assert.equal((await otherStudent.db.rpc('adam_confirm_chat_change', { proposal_id: result.proposal.id, approve: true })).data, 'missing');
  assert.deepEqual(await Promise.all([decide(student, result.proposal), decide(student, result.proposal)]), ['applied', 'applied']);
  assert.equal(read(await student.db.from('adam_tasks').select('id').eq('course_id', course.id), 'Verificar tarea única').length, 1);
  assert.equal(read(await student.db.from('adam_events').select('id').eq('course_id', course.id).eq('type', 'Estudio'), 'Verificar evento único').length, 1);
  assert.equal((await student.db.from('adam_grades').update({ score: 20 }).eq('course_id', course.id)).error?.code, '42501');

  for (let i = 0; i < 5; i++) {
    const check = await say(otherStudent, diagnosis, 'alojado · diagnóstico');
    assert.match(check.answer.content, /8\/20/);
    assert.equal(check.proposal, null);
  }

  let localTrace;
  if (process.env.ADAM_QA_LOCAL_INFERENCE === 'true') {
    const local = await edge(localChatEndpoint, null, undefined, 'http://127.0.0.1:5173');
    assert.equal(local.data?.privateInput, true, 'El modelo local y el permiso del backend deben estar configurados.');
    const localPlan = `${plan}. Mi disponibilidad para el plan es ${nextDate(2)} 18:00–20:00.`;
    for (let i = 0; i < 3; i++) {
      const execution = await say(student, localPlan, 'local · plan con inferencia real', null, localChatEndpoint);
      localTrace = execution;
      const modelSteps = execution.trace.steps.filter(step => step.modelAttempts?.length);
      assert.deepEqual(modelSteps.map(step => step.agent), ['explainer', 'advisor']);
      assert.ok(modelSteps.every(step => step.modelAttempts.some(attempt => attempt.status === 'completed')),
        JSON.stringify(modelSteps.map(step => ({ agent: step.agent, attempts: step.modelAttempts }))));
      const steps = modelSteps.map(({ agent, modelAttempts }) => ({ agent, modelAttempts }));
      console.log(JSON.stringify({ localRun: i + 1, tokens: execution.trace.tokens, steps }));
    }
  }
  if (process.env.ADAM_QA_BROWSER === 'true') await verifyBrowser(student, teacher, localTrace);
  for (const [label, samples] of timings) {
    console.log(JSON.stringify({ scenario: label, n: samples.length, p95EdgeMs: p95(samples.map(s => s.wallMs)), p95CoreMs: p95(samples.map(s => s.coreMs)) }));
  }
  console.log(JSON.stringify({ studentCapabilities: capability.data, teacherCapabilities: teacherCapability.data, jwtRlsAndPersistence: true }));
} finally {
  const cleanup = await Promise.allSettled(temporary.reverse().map(id => admin.auth.admin.deleteUser(id)));
  const removed = cleanup.filter(result => result.status === 'fulfilled' && !result.value.error).length;
  console.log(`Cuentas temporales eliminadas: ${removed}/${temporary.length}.`);
  assert.equal(removed, temporary.length, 'Verifica la limpieza de las cuentas de prueba.');
}
