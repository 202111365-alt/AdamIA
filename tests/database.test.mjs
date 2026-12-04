import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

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
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  const agentMigration = '20261204000300_adam_ejecucion_agentes.sql';
  for (const filename of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
    if (filename === agentMigration) continue;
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
  const course = (await db.query("insert into public.adam_courses(name) values ('Curso de prueba') returning id")).rows[0].id;
  const task = (await db.query("insert into public.adam_tasks(course_id,title,due,priority,status) values ($1,'Entrega','2026-12-18','Alta','Pendiente') returning id", [course])).rows[0].id;
  assert.equal((await db.query('select title from public.adam_events where task_id = $1', [task])).rows[0].title, 'Entrega');
  await db.query("update public.adam_tasks set title = 'Entrega corregida' where id = $1", [task]);
  assert.equal((await db.query('select title from public.adam_events where task_id = $1', [task])).rows[0].title, 'Entrega corregida');
  assert.equal((await db.query('delete from public.adam_events where task_id = $1 returning id', [task])).rows.length, 0);
  await db.query("insert into public.adam_preferences(name,accent,sidebar_pinned) values ('Anto Pérez','#175d97',true)");
  await db.query("insert into public.adam_resources(course_id, title, type, content) values ($1, 'Apunte', 'Nota', 'Contenido privado')", [course]);
  await db.query("insert into public.adam_study_sessions(date, minutes) values ('2026-12-01', 25)");
  const grade = (await db.query("insert into public.adam_grades(course_id,title,score,weight,assessed_on) values ($1,'Parcial',16,60,'2026-12-01') returning id", [course])).rows[0].id;
  await assert.rejects(db.query("insert into public.adam_grades(course_id,title,score,weight,assessed_on) values ($1,'Final',12,41,'2026-12-18')", [course]), /ADAM_PESO_MAXIMO/);
  await db.query("update public.adam_grades set weight = 65 where id = $1", [grade]);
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

  await t.test('la migración de agentes conserva filas, permisos y una propuesta anterior en una base poblada', async () => {
    await db.exec('reset role');
    const snapshot = async () => {
      const data = {};
      for (const table of ['auth.users', 'public.adam_preferences', 'public.adam_courses', 'public.adam_grades', 'public.adam_tasks',
        'public.adam_events', 'public.adam_threads', 'public.adam_messages', 'public.adam_chat_proposals', 'adam_private.ai_runs']) {
        data[table] = (await db.query(`select to_jsonb(r) - 'agent_execution' as row from ${table} r order by 1`)).rows;
      }
      return data;
    };
    const before = await snapshot();
    await db.exec(await readFile(new URL(agentMigration, migrations), 'utf8'));
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual((await db.query('select agent_execution from public.adam_messages where agent_execution is not null')).rows, []);
    assert.equal((await db.query(`select relrowsecurity from pg_class where oid = 'public.adam_messages'::regclass`)).rows[0].relrowsecurity, true);
    assert.equal((await db.query(`select has_function_privilege('authenticated', 'public.adam_finish_agent_chat(uuid,uuid,text,boolean,jsonb,jsonb)', 'execute') as allowed`)).rows[0].allowed, false);
  });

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
  assert.equal(Number((await courseOutcome())[0].weight), 65);
  assert.equal(Number((await courseOutcome())[0].contribution), 10.4);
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
  await db.query('update public.adam_grades set score = 17 where id = $1', [grade]);
  assert.equal(await decide(gradeDraft, true), 'stale');
  assert.equal(Number((await db.query('select score from public.adam_grades where id = $1', [grade])).rows[0].score), 17);

  const coreBatch = async actions => {
    await as('authenticated', identities.first);
    const message = (await db.query('select public.adam_add_message($1, $2) as entry', [thread, 'Lote de prueba'])).rows[0].entry;
    await as('service_role');
    assert.equal((await db.query('select public.adam_claim_ai($1,$2) as result', [identities.first, message.messageId])).rows[0].result, 'claimed');
    assert.equal(await finishChat(message.messageId, { kind: 'core.batch', actions }), true);
    await as('authenticated', identities.first);
    return (await db.query("select id from public.adam_chat_proposals where kind = 'core.batch' and status = 'pending'")).rows[0].id;
  };
  const coreCourse = crypto.randomUUID();
  const coreTask = crypto.randomUUID();
  const createCore = (entity, data, id = crypto.randomUUID()) => ({ entity, operation: 'create', id, data });
  const batch = await coreBatch([
    createCore('course', { name: 'Álgebra Core' }, coreCourse),
    createCore('task', { course_id: coreCourse, title: 'Práctica Core', due: '2026-12-21', priority: 'Alta', status: 'En progreso', progress: 50 }, coreTask),
    createCore('event', { course_id: coreCourse, title: 'Clase Core', type: 'Clase', date: '2026-12-21', time: '12:30' }),
    createCore('grade', { course_id: coreCourse, title: 'Parcial Core', score: 17, weight: 70, assessed_on: '2026-12-01' }),
    createCore('reminder', { task_id: coreTask, remind_at: '2026-12-20T10:00:00-05:00' }),
    createCore('resource', { course_id: coreCourse, title: 'Material Core', type: 'Nota', content: 'Capítulo seis' }),
    createCore('study', { date: '2026-12-21', minutes: 45 }),
    createCore('memory', { title: 'Horario Core', content: 'Repaso los martes' }),
  ]);
  await as('authenticated', identities.second);
  assert.equal(await decide(batch, true), 'missing');
  await as('authenticated', identities.first);
  assert.equal((await db.query('select id from public.adam_courses where id = $1', [coreCourse])).rows.length, 0);
  assert.equal(await decide(batch, true), 'applied');
  assert.equal(await decide(batch, true), 'applied');
  assert.equal((await db.query('select * from public.adam_events where course_id = $1', [coreCourse])).rows.length, 2);
  assert.equal((await db.query('select * from public.adam_memories')).rows.length, 1);
  const taskBefore = (await db.query('select to_jsonb(t) as row from public.adam_tasks t where id = $1', [coreTask])).rows[0].row;
  const staleBatch = await coreBatch([createCore('memory', { title: 'Revertir Core', content: 'No debe persistir' }),
    { entity: 'task', operation: 'update', id: coreTask, before: taskBefore, data: { status: 'Completada', progress: 100 } }]);
  await db.query("update public.adam_tasks set priority = 'Baja' where id = $1", [coreTask]);
  assert.equal(await decide(staleBatch, true), 'stale');
  assert.equal((await db.query("select id from public.adam_memories where title = 'Revertir Core'")).rows.length, 0);

  await as('authenticated', identities.second);
  for (const table of ['preferences', 'courses', 'tasks', 'events', 'resources', 'grades', 'study_sessions', 'reminders', 'threads', 'messages', 'memories']) {
    assert.equal((await db.query(`select user_id from public.adam_${table}`)).rows.length, 0);
  }
  assert.equal((await db.query('delete from public.adam_courses where id = $1 returning id', [course])).rows.length, 0);
  assert.equal((await db.query("update public.adam_resources set title = 'Cambio ajeno' returning id")).rows.length, 0);
  assert.equal((await db.query('select * from public.adam_courses')).rows.length, 0);
  assert.equal((await db.query('select * from public.adam_resources')).rows.length, 0);
  assert.equal((await db.query('select * from public.adam_preferences')).rows.length, 0);
  await db.query("insert into public.adam_preferences(name) values ('Nombre de la segunda cuenta')");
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

  await t.test('traza multiagente y confirmación atómica con aislamiento y calendario actualizado', async () => {
    const student = crypto.randomUUID();
    await db.exec('reset role');
    await db.query("insert into auth.users values ($1, 'planificador@urp.edu.pe', now(), null)", [student]);
    await as('authenticated', student);
    const plannedCourse = (await db.query("insert into public.adam_courses(name) values ('Cálculo del plan') returning id")).rows[0].id;
    await db.query("insert into public.adam_preferences(name,chat_academic) values ('Planificador',true)");
    const date = (await db.query("select to_char((now() at time zone 'America/Lima')::date + 3, 'YYYY-MM-DD') as day")).rows[0].day;
    const createPlan = async (start, end, title) => {
      await as('authenticated', student);
      const { messageId } = (await db.query("select public.adam_add_message(null, 'Organiza mi horario de estudio') as entry")).rows[0].entry;
      const trace = { id: crypto.randomUUID(), status: 'completed', durationMs: 2, model: 'modelo-fixture', tokens: null, steps: [
        { agent: 'explainer', status: 'completed', modelAttempts: [{ provider: 'compatible', model: 'modelo-fixture', durationMs: 1, tokens: 19, status: 'completed' }] },
        { agent: 'advisor', status: 'completed', modelAttempts: [{ provider: 'compatible', model: 'modelo-fixture', durationMs: 1, tokens: null, status: 'failed', issue: 'timeout' }] },
      ] };
      const draft = { kind: 'core.batch', study_schedule: [{ date, start, end }], actions: [
        createCore('event', { course_id: plannedCourse, title, type: 'Estudio', date, time: start }),
        createCore('task', { course_id: plannedCourse, title, due: date, priority: 'Alta', status: 'Pendiente', progress: 0 }),
      ] };
      const finish = () => db.query('select public.adam_finish_agent_chat($1,$2,$3,$4,$5,$6) as ok',
        [student, messageId, 'Horario preparado', true, draft, trace]);
      await assert.rejects(finish(), { code: '42501' });
      await as('service_role');
      assert.equal((await db.query('select public.adam_claim_ai($1,$2) as result', [student, messageId])).rows[0].result, 'claimed');
      assert.equal((await finish()).rows[0].ok, true);
      assert.equal((await finish()).rows[0].ok, false);
      await as('authenticated', student);
      const pair = (await db.query(`select p.id, m.agent_execution from public.adam_chat_proposals p
        join public.adam_messages m on p.message_id = m.id where m.agent_execution->>'id' = $1`, [trace.id])).rows[0];
      assert.deepEqual(pair.agent_execution, trace);
      return pair.id;
    };
    const firstPlan = await createPlan('11:00', '11:45', 'Repaso confirmado');
    const overlappingPlan = await createPlan('11:30', '12:00', 'Otro plan en el mismo rango');
    const changedCalendar = await createPlan('15:00', '15:45', 'Conflicto posterior');
    const consentRevoked = await createPlan('18:00', '18:45', 'Consentimiento revocado');
    await db.query("insert into public.adam_events(title,date,time,type) values ('Clase agregada después',$1,'14:30','Clase')", [date]);
    assert.equal((await db.query('select count(*)::integer as count from public.adam_tasks')).rows[0].count, 0);
    await as('authenticated', identities.second);
    assert.equal(await decide(firstPlan, true), 'missing');
    assert.equal((await db.query('select agent_execution from public.adam_messages where agent_execution is not null')).rows.length, 0);
    await as('authenticated', student);
    const outcomes = await Promise.all([decide(firstPlan, true), decide(firstPlan, true)]);
    assert.deepEqual(outcomes, ['applied', 'applied']);
    assert.equal(await decide(overlappingPlan, true), 'stale');
    assert.equal(await decide(changedCalendar, true), 'stale');
    await db.query('update public.adam_preferences set chat_academic = false');
    assert.equal(await decide(consentRevoked, true), 'stale');
    assert.deepEqual((await db.query('select title from public.adam_tasks')).rows, [{ title: 'Repaso confirmado' }]);
    assert.deepEqual((await db.query('select title, type from public.adam_events order by time')).rows, [
      { title: 'Repaso confirmado', type: 'Estudio' }, { title: 'Clase agregada después', type: 'Clase' }, { title: 'Repaso confirmado', type: 'Tarea' },
    ]);
  });
});
