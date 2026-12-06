import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('la migración pendiente conserva el padrón, las notas y el seguimiento cuando la autorización por defecto no se aplicó', async t => {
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
  const candidate = '20261206213906_adam_explicit_chat_consent.sql';
  const automaticConsent = '20261206210000_adam_chat_default_on.sql';
  const apply = async file => db.exec(await readFile(new URL(file, migrations), 'utf8'));
  for (const file of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
    if (file !== candidate && file !== automaticConsent) await apply(file);
  }
  const query = async (sql, params) => (await db.query(sql, params)).rows;
  const [teacher, student] = [crypto.randomUUID(), crypto.randomUUID()];
  const as = async (role, account = '') => {
    await db.exec('reset role');
    await query("select set_config('request.jwt.claim.sub',$1,false)", [account]);
    await db.exec('set role ' + role);
  };
  await query("insert into auth.users values ($1,'qa-docente@urp.edu.pe',now(),null),($2,'qa-alumno@urp.edu.pe',now(),null)", [teacher, student]);
  await query('insert into public.adam_teachers(user_id) values ($1)', [teacher]);
  await query('insert into public.adam_preferences(user_id,chat_academic,chat_history) values ($1,true,true)', [student]);
  await as('authenticated', teacher);
  const [course] = await query("insert into public.adam_classes(name) values ('Curso QA') returning id");
  const [record] = await query(`insert into public.adam_teacher_records(name,email,course,academic_class_id,sessions,absences)
    values ('Alumno QA','qa-alumno@urp.edu.pe','Curso QA',$1,8,3) returning id`, [course.id]);
  const [assessment] = await query(`insert into public.adam_assessments(academic_class_id,title,weight,assessed_on)
    values ($1,'Evaluación QA',40,current_date) returning id`, [course.id]);
  await query('select public.adam_save_assessment_score($1,$2,8)', [assessment.id, record.id]);
  const [alert] = await query('select id from public.adam_teacher_alerts where record_id=$1', [record.id]);
  await query("select public.adam_teacher_add_followup($1,'Comentario QA','Tutoría',null,'en_seguimiento')", [alert.id]);
  await db.exec('reset role');

  const protectedTables = ['adam_teacher_records', 'adam_classes', 'adam_courses', 'adam_grades', 'adam_teacher_alerts', 'adam_teacher_followups'];
  const snapshot = () => Promise.all(protectedTables.map(table => query('select * from public.' + table + ' order by id')));
  const before = await snapshot();
  assert.deepEqual(before.map(rows => rows.length), protectedTables.map(() => 1));
  await apply(candidate);
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(await query('select chat_academic,chat_history,chat_consent from public.adam_preferences where user_id=$1', [student]),
    [{ chat_academic: true, chat_history: true, chat_consent: false }]);
  assert.deepEqual(await query(`select has_function_privilege('authenticated','public.adam_begin_chat(uuid,uuid,boolean)','execute') as client,
    has_function_privilege('service_role','public.adam_begin_chat(uuid,uuid,boolean)','execute') as backend`), [{ client: false, backend: true }]);

  await as('authenticated', student);
  const [message] = await query("select public.adam_add_message(null,'Pregunta QA') as result");
  await as('service_role');
  const [claim] = await query('select public.adam_begin_chat($1,$2,true) as result', [student, message.result.messageId]);
  const [answer] = await query("select public.adam_save_chat($1,$2,$3,'Respuesta QA',false,null,null) as saved",
    [student, message.result.messageId, claim.result.lease]);
  assert.equal(answer.saved, true);
});
