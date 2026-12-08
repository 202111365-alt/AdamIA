import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { installStorageFixture } from './storage-fixture.mjs';

const identities = {
  first: '8a13f0a0-3234-44bc-9e7c-4763401b66ca',
  second: '61aed8c3-18dc-4307-9528-aaced20757e7',
  external: 'cd52447a-53af-4b88-b705-64fc08892900',
  unconfirmed: '900e3343-9ad4-4545-95e9-af1e469ac96b',
};

test('migraciones PostgreSQL, hook y aislamiento institucional', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role supabase_auth_admin;
    create schema auth;
    grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, banned_until timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
  `);
  await installStorageFixture(db);
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  for (const filename of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(filename, migrations), 'utf8'));
  }
  await db.query(`
    insert into auth.users values ($1, 'primera@urp.edu.pe', now(), null),
      ($2, 'segunda@urp.edu.pe', now(), null), ($3, 'persona@example.org', now(), null),
      ($4, 'pendiente@urp.edu.pe', null, null)
  `, Object.values(identities));

  async function as(role, id = '') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec('set role ' + role);
  }
  await as('supabase_auth_admin');
  const hook = async (email, provider) => (await db.query('select public.adam_before_user_created($1) as decision', [
    JSON.stringify({ user: { email, app_metadata: { provider } } }),
  ])).rows[0].decision;
  assert.deepEqual(await hook('PRIMERA@urp.edu.pe', 'google'), {});
  assert.equal((await hook('persona@urp.edu.pe.example.org', 'email')).error.http_code, 403);
  assert.equal((await hook('persona@urp.edu.pe', 'github')).error.http_code, 403);

  await as('authenticated', identities.first);
  await db.query('insert into public.adam_study_memory values ($1, $2)', [identities.first, 'Estudio 30 minutos cada tarde.']);
  await assert.rejects(db.query('update public.adam_study_memory set study_context = $1', ['x'.repeat(1201)]), { code: '23514' });
  await assert.rejects(db.query("update public.adam_study_memory set study_context = E'\\n\\t'"), { code: '23514' });
  await as('authenticated', identities.second);
  assert.deepEqual((await db.query('select study_context from public.adam_study_memory')).rows, []);
  assert.equal((await db.query("update public.adam_study_memory set study_context = 'Ajena' where user_id = $1", [identities.first])).affectedRows, 0);
  assert.equal((await db.query('delete from public.adam_study_memory where user_id = $1', [identities.first])).affectedRows, 0);
  await assert.rejects(db.query("insert into public.adam_study_memory values ($1, 'Ajena')", [identities.first]), { code: '42501' });
  await as('authenticated', identities.external);
  await assert.rejects(db.query("insert into public.adam_study_memory values ($1, 'No institucional')", [identities.external]), { code: '42501' });
  await as('anon');
  await assert.rejects(db.query('select study_context from public.adam_study_memory'), { code: '42501' });
  await as('authenticated', identities.first);
  const { rows: [ownMemory] } = await db.query('select study_context from public.adam_study_memory');
  assert.equal(ownMemory.study_context, 'Estudio 30 minutos cada tarde.');
  await db.query('insert into public.adam_study_memory values ($1, $2) on conflict (user_id) do update set study_context = excluded.study_context', [identities.first, 'Prefiero ejemplos con ejercicios.']);
  assert.equal((await db.query('delete from public.adam_study_memory returning study_context')).rows[0].study_context, 'Prefiero ejemplos con ejercicios.');
  await assert.rejects(db.query("insert into public.adam_courses(name) values ('Curso propio')"), { code: '42501' });
  await db.exec('reset role');
  const personal = (await db.query("insert into public.adam_courses(user_id, name) values ($1, 'Curso anterior') returning id", [identities.first])).rows[0].id;
  await db.query('insert into public.adam_teachers(user_id) values ($1)', [identities.second]);
  await db.query(`insert into public.adam_teacher_records(teacher_id, name, email, course, grade)
    values ($1, 'Primera', 'primera@urp.edu.pe', 'Curso de prueba', 16)`, [identities.second]);
  await as('authenticated', identities.first);
  const course = (await db.query("select id from public.adam_courses where name = 'Curso de prueba'")).rows[0].id;
  assert.equal((await db.query('select id from public.adam_courses where id = $1', [personal])).rows.length, 0);
  const task = (await db.query("insert into public.adam_tasks(course_id,title,due,priority,status) values ($1,'Entrega','2026-12-18','Alta','Pendiente') returning id", [course])).rows[0].id;
  assert.equal((await db.query('select title from public.adam_events where task_id = $1', [task])).rows[0].title, 'Entrega');
  await db.query("update public.adam_tasks set title = 'Entrega corregida' where id = $1", [task]);
  assert.equal((await db.query('select title from public.adam_events where task_id = $1', [task])).rows[0].title, 'Entrega corregida');
  assert.equal((await db.query('delete from public.adam_events where task_id = $1 returning id', [task])).rows.length, 0);
  assert.deepEqual((await db.query('select chat_consent,chat_academic,chat_history,chat_study_memory from public.adam_preferences')).rows,
    [{ chat_consent: false, chat_academic: false, chat_history: false, chat_study_memory: false }]);
  await db.query("update public.adam_preferences set name = 'Anto Pérez', accent = '#175d97', sidebar_pinned = true, chat_consent = true, chat_academic = true, chat_study_memory = true");
  await db.query("insert into public.adam_resources(course_id, title, type, content) values ($1, 'Apunte', 'Nota', 'Contenido privado')", [course]);
  const attachmentId = crypto.randomUUID();
  const fileName = `${crypto.randomUUID()}.docx`;
  const attachmentPath = `${identities.first}/${attachmentId}/${fileName}`;
  const foreignPath = `${identities.second}/${attachmentId}/${fileName}`;
  const upload = path => db.query("insert into storage.objects(bucket_id, name) values ('adam-study-resources', $1)", [path]);
  await assert.rejects(upload(foreignPath), { code: '42501' });
  await upload(attachmentPath);
  const saveAttachment = (type, path) => db.query(`insert into public.adam_resources(id, title, type, attachment_path, attachment_name)
    values ($1, 'Guía de estudio', $2, $3, 'Guía.docx')`, [attachmentId, type, path]);
  await assert.rejects(saveAttachment('Word', foreignPath), { code: '23514' });
  await assert.rejects(saveAttachment('Excel', attachmentPath), { code: '23514' });
  await saveAttachment('Word', attachmentPath);
  assert.equal((await db.query('select name from storage.objects')).rows[0].name, attachmentPath);
  assert.equal((await db.query('delete from storage.objects returning name')).rows.length, 0);
  await as('authenticated', identities.second);
  assert.equal((await db.query('select name from storage.objects')).rows.length, 0);
  assert.equal((await db.query('delete from storage.objects returning name')).rows.length, 0);
  await as('authenticated', identities.external);
  await assert.rejects(upload(`${identities.external}/${attachmentId}/${fileName}`), { code: '42501' });
  await as('anon');
  assert.equal((await db.query('select name from storage.objects')).rows.length, 0);
  await as('authenticated', identities.first);
  await db.query('delete from public.adam_resources where id = $1', [attachmentId]);
  assert.equal((await db.query('delete from storage.objects returning name')).rows.length, 1);
  await db.query("insert into public.adam_study_sessions(date, minutes) values ('2026-12-01', 25)");
  const grade = (await db.query('select id from public.adam_grades where course_id = $1', [course])).rows[0].id;
  await assert.rejects(db.query("insert into public.adam_grades(course_id,title,score,weight,assessed_on) values ($1,'Final',12,41,'2026-12-18')", [course]), { code: '42501' });
  await db.query("insert into public.adam_reminders(task_id,remind_at) values ($1, '2026-12-17T23:00:00Z')", [task]);
  const saved = (await db.query("select public.adam_add_message(null, 'Pregunta de prueba') as entry")).rows[0].entry;
  const thread = saved.threadId;
  assert.equal((await db.query('select role from public.adam_messages')).rows[0].role, 'user');
  await assert.rejects(db.query("insert into public.adam_messages(thread_id, role, content) values ($1,'assistant','Falso')", [thread]));
  await assert.rejects(db.query('select public.adam_claim_ai($1,$2)', [identities.first, saved.messageId]));
  await as('service_role');
  const claim = async account => (await db.query('select public.adam_claim_ai($1,$2) as result', [account, saved.messageId])).rows[0].result;
  assert.equal(await claim(identities.second), 'missing');
  assert.equal(await claim(identities.first), 'claimed');
  assert.equal(await claim(identities.first), 'duplicate');
  const finish = async () => (await db.query("select public.adam_finish_ai($1,$2,'Respuesta de prueba') as result", [identities.first, saved.messageId])).rows[0].result;
  assert.equal(await finish(), true);
  assert.equal(await finish(), false);
  await as('authenticated', identities.first);
  assert.deepEqual((await db.query('select role from public.adam_messages order by created_at')).rows.map(row => row.role), ['user', 'assistant']);
  const followup = (await db.query('select public.adam_add_message($1, $2) as entry', [thread, 'Reintento de prueba'])).rows[0].entry;
  await as('service_role');
  const claimFollowup = async () => (await db.query('select public.adam_claim_ai($1,$2) as result', [identities.first, followup.messageId])).rows[0].result;
  assert.equal(await claimFollowup(), 'claimed');
  assert.equal(await claimFollowup(), 'duplicate');
  await db.exec('reset role');
  await db.query("update adam_private.ai_runs set started_at = now() - interval '2 minutes'", []);
  await as('service_role');
  assert.equal(await claim(identities.first), 'duplicate');
  assert.equal(await claimFollowup(), 'claimed');
  assert.equal(await claimFollowup(), 'duplicate');

  const taskDraft = { kind: 'task.create', courseId: course, title: 'Propuesta temporal', due: '2026-12-21', priority: 'Media' };
  const finishChat = async (messageId, draft) => (await db.query(
    'select public.adam_finish_chat($1,$2,$3,true,$4) as ok', [identities.first, messageId, 'Propuesta para revisar.', JSON.stringify(draft)],
  )).rows[0].ok;
  assert.equal(await finishChat(followup.messageId, taskDraft), true);
  assert.equal(await finishChat(followup.messageId, taskDraft), false);
  await as('authenticated', identities.first);
  const proposal = (await db.query("select id from public.adam_chat_proposals where kind = 'task.create'")).rows[0].id;
  const countDraft = async () => (await db.query("select id from public.adam_tasks where title = 'Propuesta temporal'")).rows.length;
  const decide = async (id, action) => (await db.query('select public.adam_confirm_chat_change($1,$2) as result', [id, action])).rows[0].result;
  assert.equal(await countDraft(), 0);
  assert.equal((await db.query('select ai_private from public.adam_messages where id = $1', [followup.messageId])).rows[0].ai_private, true);
  const courseOutcome = async () => (await db.query('select * from public.adam_chat_outcomes(array[$1::uuid])', [course])).rows;
  assert.equal(Number((await courseOutcome())[0].goal), 11);
  await db.query('update public.adam_courses set passing_grade = 12.5 where id = $1', [course]);
  assert.equal(Number((await courseOutcome())[0].goal), 12.5);
  assert.equal(Number((await courseOutcome())[0].weight), 100);
  assert.equal(Number((await courseOutcome())[0].contribution), 16);
  await assert.rejects(db.query("update public.adam_chat_proposals set status = 'applied' where id = $1", [proposal]));
  await as('authenticated', identities.second);
  assert.deepEqual(await courseOutcome(), []);
  assert.equal((await db.query('select id from public.adam_chat_proposals')).rows.length, 0);
  assert.equal(await decide(proposal, true), 'missing');
  await as('authenticated', identities.first);
  assert.equal(await decide(proposal, true), 'applied');
  assert.equal(await decide(proposal, true), 'applied');
  assert.equal(await countDraft(), 1);
  const draftEvent = await db.query("select title from public.adam_events where title = 'Propuesta temporal'");
  assert.equal(draftEvent.rows.length, 1);
  const replace = (await db.query('select public.adam_add_message($1, $2) as entry', [thread, 'Cambia la nota de prueba'])).rows[0].entry;
  await as('service_role');
  assert.equal((await db.query('select public.adam_claim_ai($1,$2) as result', [identities.first, replace.messageId])).rows[0].result, 'claimed');
  assert.equal(await finishChat(replace.messageId, { kind: 'grade.update', gradeId: grade, score: 18, expectedScore: 16 }), true);
  await as('authenticated', identities.first);
  const gradeDraft = (await db.query("select id from public.adam_chat_proposals where kind = 'grade.update'")).rows[0].id;
  await assert.rejects(db.query('update public.adam_grades set score = 17 where id = $1', [grade]), { code: '42501' });
  assert.equal(await decide(gradeDraft, true), 'stale');
  assert.equal(Number((await db.query('select score from public.adam_grades where id = $1', [grade])).rows[0].score), 16);

  const coreBatch = async (actions, study_schedule) => {
    await as('authenticated', identities.first);
    const message = (await db.query('select public.adam_add_message($1, $2) as entry', [thread, 'Lote de prueba'])).rows[0].entry;
    await as('service_role');
    assert.equal((await db.query('select public.adam_claim_ai($1,$2) as result', [identities.first, message.messageId])).rows[0].result, 'claimed');
    assert.equal(await finishChat(message.messageId, { kind: 'core.batch', actions, study_schedule }), true);
    await as('authenticated', identities.first);
    return (await db.query("select id from public.adam_chat_proposals where kind = 'core.batch' and status = 'pending'")).rows[0].id;
  };
  const forbiddenBatch = await coreBatch([
    { entity: 'memory', operation: 'create', id: crypto.randomUUID(), data: { title: 'Cambio bloqueado', content: 'Debe revertirse' } },
    { entity: 'course', operation: 'create', id: crypto.randomUUID(), data: { name: 'Curso bloqueado' } },
  ]);
  assert.equal(await decide(forbiddenBatch, true), 'stale');
  assert.equal((await db.query('select id from public.adam_memories')).rows.length, 0);
  const coreCourse = course;
  const coreTask = crypto.randomUUID();
  const createCore = (entity, data, id = crypto.randomUUID()) => ({ entity, operation: 'create', id, data });
  const batch = await coreBatch([
    createCore('task', { course_id: coreCourse, title: 'Práctica Core', due: '2026-12-21', priority: 'Alta', status: 'En progreso', progress: 50 }, coreTask),
    createCore('event', { course_id: coreCourse, title: 'Clase Core', type: 'Clase', date: '2026-12-21', time: '12:30' }),
    createCore('reminder', { task_id: coreTask, remind_at: '2026-12-20T10:00:00-05:00' }),
    createCore('resource', { course_id: coreCourse, title: 'Material Core', type: 'Nota', content: 'Capítulo seis' }),
    createCore('study', { date: '2026-12-21', minutes: 45 }),
    createCore('memory', { title: 'Horario Core', content: 'Repaso los martes' }),
  ]);
  await as('authenticated', identities.second);
  assert.equal(await decide(batch, true), 'missing');
  await as('authenticated', identities.first);
  assert.equal((await db.query('select id from public.adam_tasks where id = $1', [coreTask])).rows.length, 0);
  assert.equal(await decide(batch, true), 'applied');
  assert.equal(await decide(batch, true), 'applied');
  assert.equal((await db.query('select * from public.adam_events where course_id = $1', [coreCourse])).rows.length, 4);
  assert.equal((await db.query('select * from public.adam_memories')).rows.length, 1);
  await db.exec('reset role');
  await db.query("update adam_private.ai_attempts set started_at = now() - interval '2 minutes'");
  await as('authenticated', identities.first);
  const taskBefore = (await db.query('select to_jsonb(t) as row from public.adam_tasks t where id = $1', [coreTask])).rows[0].row;
  const staleBatch = await coreBatch([createCore('memory', { title: 'Revertir Core', content: 'No debe persistir' }),
    { entity: 'task', operation: 'update', id: coreTask, before: taskBefore, data: { status: 'Completada', progress: 100 } }]);
  await db.query("update public.adam_tasks set priority = 'Baja' where id = $1", [coreTask]);
  assert.equal(await decide(staleBatch, true), 'stale');
  assert.equal((await db.query("select id from public.adam_memories where title = 'Revertir Core'")).rows.length, 0);

  await db.query('update public.adam_preferences set chat_academic = true');
  const { previous_day, plan_day } = (await db.query(`select
    ((now() at time zone 'America/Lima')::date + 1)::text as previous_day,
    ((now() at time zone 'America/Lima')::date + 2)::text as plan_day`)).rows[0];
  const overnight = await coreBatch([createCore('event', {
    course_id: course, title: 'Bloque nocturno', type: 'Estudio', date: plan_day, time: '00:30',
  })], [{ date: plan_day, start: '00:30', end: '01:00' }]);
  await db.query(`insert into public.adam_events(course_id,title,date,time,type) values ($1,'Clase nocturna',$2,'23:30:30','Clase')`, [course, previous_day]);
  assert.equal(await decide(overnight, true), 'stale');
  assert.equal((await db.query("select id from public.adam_events where title = 'Bloque nocturno'")).rows.length, 0);

  const revoked = await coreBatch([createCore('memory', { title: 'Permiso retirado', content: 'No debe guardarse' })]);
  await db.query('update public.adam_preferences set chat_study_memory = false');
  assert.equal(await decide(revoked, true), 'stale');
  assert.equal((await db.query("select id from public.adam_memories where title = 'Permiso retirado'")).rows.length, 0);

  const queued = (await db.query('select public.adam_add_message($1, $2) as entry', [thread, '¿Cómo voy en mis cursos?'])).rows[0].entry;
  const begin = async (account, academicOnly) => (await db.query(
    'select public.adam_begin_chat($1,$2,$3) as claim', [account, queued.messageId, academicOnly],
  )).rows[0].claim;
  const release = lease => db.query('select public.adam_release_chat($1,$2,$3)', [identities.first, queued.messageId, lease]);
  const save = async lease => (await db.query(
    "select public.adam_save_chat($1,$2,$3,'Promedio verificado: 16/20',true,null,$4) as saved",
    [identities.first, queued.messageId, lease, JSON.stringify({ academicFocus: course, model: null, contextPermissions: ['academic'] })],
  )).rows[0].saved;
  await assert.rejects(begin(identities.first, true), { code: '42501' });
  await as('service_role');
  assert.equal((await begin(identities.second, true)).status, 'missing');
  const firstLease = (await begin(identities.first, true)).lease;
  assert.ok(firstLease);
  assert.equal((await begin(identities.first, true)).status, 'duplicate');
  await release(firstLease);
  const retryLease = (await begin(identities.first, true)).lease;
  assert.notEqual(retryLease, firstLease);
  assert.equal(await save(firstLease), false);
  assert.equal(await save(retryLease), true);
  await release(retryLease);
  assert.equal((await begin(identities.first, true)).status, 'duplicate');
  await as('authenticated', identities.first);
  assert.deepEqual((await db.query("select thread_id, agent_execution->>'academicFocus' as focus from public.adam_messages where content = 'Promedio verificado: 16/20'")).rows,
    [{ thread_id: thread, focus: course }]);

  await as('authenticated', identities.second);
  for (const table of ['courses', 'tasks', 'events', 'resources', 'grades', 'study_sessions', 'reminders', 'threads', 'messages', 'memories']) {
    assert.equal((await db.query(`select user_id from public.adam_${table}`)).rows.length, 0);
  }
  await assert.rejects(db.query('delete from public.adam_courses where id = $1 returning id', [course]), { code: '42501' });
  assert.equal((await db.query("update public.adam_resources set title = 'Cambio ajeno' returning id")).rows.length, 0);
  assert.equal((await db.query('select * from public.adam_courses')).rows.length, 0);
  assert.equal((await db.query('select * from public.adam_resources')).rows.length, 0);
  assert.deepEqual((await db.query('select user_id,chat_consent,chat_academic from public.adam_preferences')).rows,
    [{ user_id: identities.second, chat_consent: false, chat_academic: false }]);
  await db.query("update public.adam_preferences set name = 'Nombre de la segunda cuenta'");
  assert.equal((await db.query('select name from public.adam_preferences')).rows[0].name, 'Nombre de la segunda cuenta');
  assert.equal((await db.query('select * from public.adam_messages')).rows.length, 0);
  assert.equal((await db.query('select * from public.adam_grades')).rows.length, 0);
  assert.equal((await db.query('select * from public.adam_reminders')).rows.length, 0);
  await assert.rejects(db.query("insert into public.adam_tasks(course_id,title,due,priority,status) values ($1,'Cruce','2026-12-18','Alta','Pendiente')", [course]));
  await assert.rejects(db.query("select public.adam_add_message($1, 'Cruce')", [thread]));

  for (const id of [identities.external, identities.unconfirmed]) {
    await as('authenticated', id);
    assert.equal((await db.query('select * from public.adam_courses')).rows.length, 0);
    await assert.rejects(db.query("insert into public.adam_courses(name) values ('Bloqueado')"));
  }
  await as('anon');
  await assert.rejects(db.query('select * from public.adam_courses'));
  await as('authenticated', identities.first);
  assert.deepEqual((await db.query('select name,accent,sidebar_pinned from public.adam_preferences')).rows, [
    { name: 'Anto Pérez', accent: '#175d97', sidebar_pinned: true },
  ]);
  await db.query('delete from public.adam_tasks where id = $1', [task]);
  assert.equal((await db.query('select * from public.adam_events where task_id = $1', [task])).rows.length, 0);
  assert.equal((await db.query('select * from public.adam_reminders where task_id = $1', [task])).rows.length, 0);

  const proof = 'b'.repeat(64);
  const digits = '804216';
  const startQr = async () => (await db.query('select public.adam_qr_start($1,$2) as entry', [proof, digits])).rows[0].entry;
  const qrStatus = async (challenge, secret = proof) =>
    (await db.query('select public.adam_qr_status($1,$2) as result', [challenge, secret])).rows[0].result;
  const approveQr = async (challenge, code = digits) =>
    (await db.query('select public.adam_qr_approve($1,$2) as result', [challenge, code])).rows[0].result;
  await as('anon');
  const { challenge, expiresAt } = await startQr();
  assert.ok(Date.parse(expiresAt) > Date.now());
  assert.equal(await qrStatus(challenge, 'c'.repeat(64)), 'invalid');
  await assert.rejects(approveQr(challenge));
  await as('authenticated', identities.external);
  assert.equal(await approveQr(challenge), false);
  await as('authenticated', identities.first);
  assert.equal(await approveQr(challenge), true);
  assert.equal(await approveQr(challenge), false);
  await assert.rejects(db.query('select public.adam_qr_redeem($1,$2)', [challenge, proof]));
  await as('service_role');
  const redeem = async secret => (await db.query('select public.adam_qr_redeem($1,$2) as owner', [challenge, secret])).rows[0].owner;
  assert.equal(await redeem('a'.repeat(64)), null);
  assert.equal(await redeem(proof), identities.first);
  assert.equal(await redeem(proof), null);
  await as('anon');
  await assert.rejects(db.query('select public.adam_qr_start($1::uuid,$2::text,$3::text)', [challenge, proof, digits]));
  const retry = (await startQr()).challenge;
  assert.notEqual(retry, challenge);
  assert.equal(await qrStatus(challenge), 'invalid');
  await as('authenticated', identities.first);
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal(await approveQr(retry, '000000'), false);
  }
  assert.equal(await approveQr(retry), false);
  await as('anon');
  assert.equal(await qrStatus(retry), 'blocked');
  const expiring = (await startQr()).challenge;
  await db.exec('reset role');
  await db.query("update adam_private.qr_requests set expires_at = now() - interval '1 second' where id = $1", [expiring]);
  await as('authenticated', identities.first);
  assert.equal(await approveQr(expiring), false);
  await as('anon');
  assert.equal(await qrStatus(expiring), 'invalid');
});
