import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { localChatEndpoint } from '../src/academic/chat-transport.ts';
import { chatEvents } from '../src/academic/chat-events.ts';
import { pdfFixture } from './pdf-fixture.ts';
import { officeFiles } from './office-fixture.mjs';

const project = process.env.VITE_SUPABASE_URL;
const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const serverKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(project, 'https://ifsckqkuejbgtrjscugh.supabase.co', 'Usa el proyecto AdamIA para esta prueba.');
assert.ok(serverKey && publishableKey, 'Configura las claves en los archivos locales de desarrollo.');

const auth = { persistSession: false, autoRefreshToken: false };
const admin = createClient(project, serverKey, { auth });
const origin = 'http://127.0.0.1:5173';
const temporaryUsers = [];

function read({ data, error }, operation) {
  if (error) throw new Error(`${operation}: ${error.code || error.status || 'falló'}`);
  return data;
}

async function createStudent() {
  const email = `adamia.qa.${crypto.randomUUID()}@urp.edu.pe`;
  const password = `${crypto.randomUUID()}aA9!`;
  const { user } = read(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Alta temporal');
  temporaryUsers.push(user.id);
  const db = createClient(project, publishableKey, { auth });
  const { session } = read(await db.auth.signInWithPassword({ email, password }), 'Sesión temporal real');
  return { db, id: user.id, token: session.access_token };
}

async function ask(student, messageId, options = {}) {
  return fetch(localChatEndpoint, { method: 'POST', headers: {
    Origin: origin, Authorization: `Bearer ${student.token}`, 'Content-Type': 'application/json',
  }, body: JSON.stringify({ messageId, ...options }), signal: AbortSignal.timeout(90_000) });
}

async function question(student, text) {
  return read(await student.db.rpc('adam_add_message', { requested_thread: null, message_text: text }), 'Guardar pregunta');
}

async function answer(student, text, options = {}) {
  const { messageId, threadId } = await question(student, text);
  const response = await ask(student, messageId, options);
  assert.equal(response.status, 200, (await response.json()).error || 'Falló la inferencia local');
  const row = read(await student.db.from('adam_messages').select('content,ai_private').eq('thread_id', threadId)
    .eq('role', 'assistant').single(), 'Leer respuesta persistida');
  return row;
}

const readiness = await fetch(localChatEndpoint, { headers: { Origin: origin }, signal: AbortSignal.timeout(5000) });
assert.equal(readiness.status, 200);
const capabilities = await readiness.json();
assert.ok(capabilities.available && capabilities.privateInput, 'Verifica la clave, el modelo local y ADAM_AI_PRIVATE_INPUT.');

try {
  const first = await createStudent();
  const second = await createStudent();
  const streaming = await question(first, '¿Cuánto es 7 por 8? Responde en una frase.');
  const liveResponse = await ask(first, streaming.messageId, { stream: true });
  assert.equal(liveResponse.status, 200);
  assert.match(liveResponse.headers.get('content-type') || '', /text\/event-stream/);
  let progressive = '', saved = false;
  for await (const chunk of chatEvents(liveResponse.body)) {
    const event = JSON.parse(chunk);
    if (typeof event.delta === 'string') {
      assert.equal(saved, false, 'El texto debe llegar antes de la confirmación de persistencia.');
      progressive += event.delta;
    }
    if (event.saved) saved = true;
  }
  assert.ok(saved && /56/.test(progressive), 'La respuesta real debe transmitirse y guardarse.');
  const streamedMessage = read(await first.db.from('adam_messages').select('content').eq('thread_id', streaming.threadId)
    .eq('role', 'assistant').single(), 'Leer respuesta transmitida');
  assert.equal(streamedMessage.content, progressive.trim());
  console.log('Respuesta real recibida por fragmentos y guardada una vez en Supabase.');
  read(await first.db.from('adam_study_memory').insert({ user_id: first.id, study_context: 'Mi palabra de estudio es Jacaranda.' }), 'Memoria A');
  read(await second.db.from('adam_study_memory').insert({ user_id: second.id, study_context: 'Mi palabra de estudio es Ceibo.' }), 'Memoria B');
  assert.deepEqual(read(await second.db.from('adam_study_memory').select('study_context').eq('user_id', first.id), 'Aislamiento de memoria'), []);
  const privateQuestion = await question(first, 'Pregunta privada de prueba.');
  assert.equal((await ask(second, privateQuestion.messageId)).status, 404, 'Una cuenta no puede consultar una pregunta ajena.');

  const memoryQuestion = '¿Cuál es mi palabra de estudio guardada? Responde solo con esa palabra o indica que no tienes el dato.';
  const withoutMemory = await answer(first, memoryQuestion, { shareStudyMemory: true });
  assert.doesNotMatch(withoutMemory.content, /jacaranda|ceibo/i);
  assert.equal(withoutMemory.ai_private, false);
  const enable = async (student, fields) => read(await student.db.from('adam_preferences')
    .upsert({ user_id: student.id, ...fields }, { defaultToNull: false }), 'Guardar permiso');
  await enable(first, { chat_study_memory: true });
  await enable(second, { chat_study_memory: true });
  assert.deepEqual(read(await second.db.from('adam_preferences').select('chat_study_memory').eq('user_id', first.id), 'Aislamiento de permisos'), []);
  assert.match((await answer(first, memoryQuestion)).content, /jacaranda/i);
  const secondMemory = await answer(second, memoryQuestion);
  assert.match(secondMemory.content, /ceibo/i);
  assert.doesNotMatch(secondMemory.content, /jacaranda/i);
  assert.equal(secondMemory.ai_private, true);
  console.log('Memoria aislada entre dos cuentas y aplicada solo con consentimiento.');

  assert.ok(capabilities.documents, 'Activa los documentos en el backend local.');
  const office = await answer(first, 'Lee ambos archivos. ¿Cuál es el nombre del proyecto del Word y qué número exacto consta en B1 de la hoja Abastos de Excel?', { attachments: officeFiles() });
  assert.match(office.content, /faro esmeralda/i);
  assert.match(office.content, /4[ .,…]?821/);
  assert.equal(office.ai_private, true);
  console.log('Word y Excel analizados juntos por el modelo local con contenido de ambos archivos.');

  const course = read(await first.db.from('adam_courses').insert({ name: 'Cálculo QA', passing_grade: 12 }).select('id').single(), 'Curso');
  const assessed_on = new Date().toISOString().slice(0, 10);
  read(await first.db.from('adam_grades').insert([
    { course_id: course.id, title: 'Parcial', score: 15, weight: 40, assessed_on },
    { course_id: course.id, title: 'Práctica', score: 13, weight: 20, assessed_on },
  ]), 'Notas');
  assert.deepEqual(read(await second.db.rpc('adam_chat_outcomes', { course_ids: [course.id] }), 'Aislamiento de contexto académico'), []);
  await enable(first, { chat_academic: true });
  const grade = await answer(first, '¿Cuál es la nota mínima que necesito para alcanzar la meta registrada de Cálculo QA? Responde en una frase.',
    { courseId: course.id });
  assert.match(grade.content, /\b8[.,]5\b/);
  assert.equal(grade.ai_private, true);
  console.log('Contexto académico autorizado y nota mínima de 8,5/20 verificados.');

  const pdf = pdfFixture('BT /F1 14 Tf 35 95 Td (Proyecto Amanecer. Entrega: viernes.) Tj ET');
  assert.match((await answer(first, '¿Cómo se llama el proyecto del PDF?', { attachment: pdf })).content, /amanecer/i);
  console.log('PDF de prueba analizado por el modelo local.');

  if (process.env.ADAM_SMOKE_IMAGE) {
    assert.ok(capabilities.images, 'Habilita la visión en el modelo local.');
    await enable(second, { chat_academic: true });
    const attachment = { mimeType: 'image/png', data: (await readFile(process.env.ADAM_SMOKE_IMAGE)).toString('base64') };
    assert.match((await answer(second, '¿Cuál es el color predominante de esta imagen?', { attachment })).content, /\b(rojo|roja|red)\b/i);
    console.log('Imagen roja de prueba analizada por el modelo local.');
  }
} finally {
  const cleanup = await Promise.allSettled(temporaryUsers.map(id => admin.auth.admin.deleteUser(id)));
  if (cleanup.some(result => result.status === 'rejected' || result.value.error)) {
    throw new Error('No se pudo confirmar la limpieza de todas las cuentas temporales.');
  }
  console.log(`Cuentas temporales eliminadas: ${cleanup.length}.`);
}
