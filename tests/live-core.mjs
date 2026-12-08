import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { localChatEndpoint } from '../src/academic/chat-transport.ts';
import { prepareCore } from '../supabase/functions/adam-chat/core.ts';

const project = process.env.VITE_SUPABASE_URL;
const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(project, 'https://ifsckqkuejbgtrjscugh.supabase.co');
assert.ok(secret && publicKey, 'Configura las claves locales de AdamIA.');
const origin = 'http://127.0.0.1:5173';
const auth = { persistSession: false, autoRefreshToken: false };
const admin = createClient(project, secret, { auth });
const temporary = [];
const ready = await fetch(localChatEndpoint, { headers: { Origin: origin } });
assert.equal((await ready.json()).coreActions, true, 'Inicia el backend local con AdamIA Core.');

function read({ data, error }, operation) {
  if (error) throw new Error(`${operation}: ${error.code || error.status || 'falló'}`);
  return data;
}

async function student() {
  const email = `adamia.qa.${crypto.randomUUID()}@urp.edu.pe`;
  const password = `${crypto.randomUUID()}aA9!`;
  const { user } = read(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Crear cuenta temporal');
  temporary.push(user.id);
  const db = createClient(project, publicKey, { auth });
  const { session } = read(await db.auth.signInWithPassword({ email, password }), 'Iniciar sesión real de prueba');
  return { db, id: user.id, email, token: session.access_token };
}

async function chat(account, message, thread = null) {
  const { messageId, threadId } = read(await account.db.rpc('adam_add_message', { requested_thread: thread, message_text: message }), 'Guardar consulta');
  const response = await fetch(localChatEndpoint, { method: 'POST', headers: {
    Origin: origin, Authorization: `Bearer ${account.token}`, 'Content-Type': 'application/json',
  }, body: JSON.stringify({ messageId }), signal: AbortSignal.timeout(90_000) });
  const payload = await response.json();
  assert.equal(response.status, 200, payload.error || 'Falló el backend local.');
  const answer = read(await account.db.from('adam_messages').select('id,content').eq('thread_id', threadId).eq('role', 'assistant')
    .order('created_at', { ascending: false }).limit(1).single(), 'Leer respuesta persistida');
  const proposal = read(await account.db.from('adam_chat_proposals').select('id,status,payload').eq('message_id', answer.id).maybeSingle(), 'Leer revisión');
  return { threadId, answer: answer.content, proposal };
}

const decide = async (account, proposal, approve = true) => read(await account.db.rpc('adam_confirm_chat_change', {
  proposal_id: proposal.id, approve,
}), 'Confirmar lote');

async function toolBatch(account, intents) {
  const prepared = await prepareCore(account.db, account.id, intents);
  assert.equal(prepared.proposal?.actions.length, intents.length, prepared.answer);
  const { messageId, threadId } = read(await account.db.rpc('adam_add_message', { requested_thread: null, message_text: 'Prueba de herramientas Core' }), 'Guardar consulta de herramientas');
  assert.equal(read(await admin.rpc('adam_claim_ai', { account: account.id, request_message: messageId }), 'Reservar consulta'), 'claimed');
  assert.equal(read(await admin.rpc('adam_finish_chat', { account: account.id, request_message: messageId, assistant_text: prepared.answer,
    private_context: true, proposed: prepared.proposal }), 'Guardar lote'), true);
  const proposal = read(await account.db.from('adam_chat_proposals').select('id').eq('thread_id', threadId).single(), 'Leer lote');
  assert.equal(await decide(account, proposal), 'applied');
}

async function checkModel(first, second) {
  const setup = await chat(first, 'Agrega en el curso Cálculo Vectorial la tarea Portafolio para el 20 de diciembre de 2030 con prioridad Alta.');
  assert.equal(setup.proposal?.payload.actions.length, 1, setup.answer);
  assert.equal(read(await first.db.from('adam_tasks').select('id'), 'Tareas antes de aprobar').length, 0);
  assert.equal(await decide(second, setup.proposal), 'missing');
  assert.deepEqual(await Promise.all([decide(first, setup.proposal), decide(first, setup.proposal)]), ['applied', 'applied']);
  const [course] = read(await first.db.from('adam_courses').select('id,name'), 'Curso confirmado');
  assert.equal(course.name, 'Cálculo Vectorial');
  const [task] = read(await first.db.from('adam_tasks').select('id,course_id,title,due,priority'), 'Tarea confirmada');
  assert.equal(task.course_id, course.id);
  assert.equal(task.title, 'Portafolio');
  assert.equal(task.due, '2030-12-20');
  assert.equal(task.priority, 'Alta');
  assert.equal(read(await first.db.from('adam_tasks').select('id'), 'Idempotencia').length, 1);
  console.log('Modelo real: tarea confirmada en un curso asignado, con aislamiento y sin duplicados.');

  const update = await chat(first, 'Completa la tarea Portafolio y cambia su fecha de entrega al 23 de diciembre de 2030.', setup.threadId);
  assert.ok(update.proposal, update.answer);
  assert.equal(await decide(first, update.proposal), 'applied');
  const completed = read(await first.db.from('adam_tasks').select('status,progress,due').eq('id', task.id).single(), 'Actualización de tarea');
  assert.deepEqual(completed, { status: 'Completada', progress: 100, due: '2030-12-23' });
  const event = read(await first.db.from('adam_events').select('date').eq('task_id', task.id).single(), 'Calendario sincronizado');
  assert.equal(event.date, '2030-12-23');
  console.log('Modelo real: seguimiento de conversación, avance y calendario actualizados.');

  const average = await chat(first, 'Calcula mi promedio actual del curso Cálculo Vectorial.', setup.threadId);
  assert.equal(average.proposal, null, average.answer);
  assert.match(average.answer, /14(?:\.00)?\/20/);

  const memory = await chat(first, 'Guarda un recuerdo llamado Horario con el texto Estudio los martes.', setup.threadId);
  assert.ok(memory.proposal, memory.answer);
  assert.equal(await decide(first, memory.proposal), 'applied');
  const listed = await chat(first, 'Consulta el recuerdo Horario.', setup.threadId);
  assert.equal(listed.proposal, null, listed.answer);
  assert.match(listed.answer, /Estudio los martes/i);
  assert.deepEqual(read(await second.db.from('adam_memories').select('id'), 'Memoria ajena'), []);

  const removal = await chat(first, 'Elimina el recuerdo Horario.', setup.threadId);
  assert.ok(removal.proposal, removal.answer);
  assert.equal(read(await first.db.from('adam_memories').select('id'), 'Memoria antes de confirmar').length, 1);
  assert.equal(await decide(first, removal.proposal), 'applied');
  assert.equal(read(await first.db.from('adam_memories').select('id'), 'Memoria eliminada').length, 0);
  console.log('Modelo real: promedio determinista, consulta y eliminación confirmada de memoria privada.');
}

async function checkTools(second) {
  await toolBatch(second, [
    { entity: 'task', operation: 'create', course: 'Física Core', fields: { title: 'Informe', due: '2030-12-20' } },
    { entity: 'event', operation: 'create', course: 'Física Core', fields: { title: 'Laboratorio', date: '2030-12-20', time: '10:30', type: 'Clase' } },
    { entity: 'reminder', operation: 'create', target: 'Informe', fields: { remind_at: '2030-12-19T10:30:00-05:00' } },
    { entity: 'resource', operation: 'create', course: 'Física Core', fields: { title: 'Material', type: 'Enlace', url: 'https://example.com/material' } },
    { entity: 'study', operation: 'create', fields: { date: '2030-12-20', minutes: 30 } },
  ]);
  await toolBatch(second, [
    { entity: 'event', operation: 'update', target: 'Laboratorio', fields: { time: '12:00' } },
    { entity: 'reminder', operation: 'delete', target: 'Informe' },
    { entity: 'resource', operation: 'delete', target: 'Material' },
    { entity: 'study', operation: 'update', target: '2030-12-20', fields: { minutes: 45 } },
  ]);
  assert.equal(read(await second.db.from('adam_events').select('time').eq('title', 'Laboratorio').single(), 'Evento manual').time, '12:00:00');
  const blocked = await second.db.from('adam_grades').update({ score: 18 });
  assert.equal(blocked.error?.code, '42501');
  assert.equal(read(await second.db.from('adam_grades').select('score').single(), 'Nota del docente').score, 16);
  assert.ok(read(await second.db.from('adam_reminders').select('dismissed_at').single(), 'Recordatorio cancelado').dismissed_at);
  assert.deepEqual(read(await second.db.from('adam_resources').select('id'), 'Recurso eliminado'), []);
  assert.equal(read(await second.db.from('adam_study_sessions').select('minutes').single(), 'Sesión actualizada').minutes, 45);
  const simulation = await prepareCore(second.db, second.id, [{ entity: 'grade', operation: 'simulate', target: 'Nota actual del docente', course: 'Física Core', fields: { score: 10 } }]);
  assert.match(simulation.answer, /10\.00\/20/);
  assert.equal(simulation.proposal, null);
  console.log('Herramientas deterministas contra Supabase real: eventos, notas, recordatorios, recursos, sesiones y simulación.');
}

try {
  const first = await student();
  const second = await student();
  const teacher = await student();
  read(await admin.from('adam_teachers').insert({ user_id: teacher.id }), 'Habilitar docente de prueba');
  read(await teacher.db.from('adam_teacher_records').insert([
    { name: 'Estudiante de prueba', email: first.email, course: 'Cálculo Vectorial', grade: 14 },
    { name: 'Estudiante de prueba', email: second.email, course: 'Física Core', grade: 16 },
  ]), 'Asignar cursos temporales');
  read(await first.db.from('adam_preferences').upsert({ user_id: first.id, chat_academic: true, chat_study_memory: true },
    { defaultToNull: false }), 'Permisos persistentes de Core');
  await Promise.allSettled([checkTools(second), checkModel(first, second)]).then(results => {
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  });
} finally {
  const cleanup = [];
  for (const id of temporary.reverse()) {
    cleanup.push(...await Promise.allSettled([admin.auth.admin.deleteUser(id)]));
  }
  if (cleanup.some(result => result.status === 'rejected' || result.value.error)) throw new Error('Verifica la limpieza de cuentas de prueba.');
  console.log(`Cuentas temporales eliminadas: ${cleanup.length}.`);
}
