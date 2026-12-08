import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { installStorageFixture } from './storage-fixture.mjs';

test('el mismo curso publica actividades, protege notas y prepara planes con la agenda docente', async t => {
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
  const directory = new URL('../supabase/migrations/', import.meta.url);
  for (const file of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, directory), 'utf8'));
  }
  const query = async (sql, params) => (await db.query(sql, params)).rows;
  const as = async (role, user = '') => {
    await db.exec('reset role');
    await query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    await db.exec('set role ' + role);
  };
  const people = Array.from({ length: 17 }, () => crypto.randomUUID());
  const [professor, other, student, classmate] = people;
  for (const [index, person] of people.entries()) {
    await query('insert into auth.users values ($1,$2,now(),null)', [person, `fixture${index}@urp.edu.pe`]);
  }
  await query('insert into adam_teachers(user_id) values ($1),($2)', [professor, other]);
  const [{ today, soon }] = await query(`select (now() at time zone 'America/Lima')::date::text as today,
    ((now() at time zone 'America/Lima')::date + 1)::text as soon`);

  await as('authenticated', professor);
  const [{ id: course }] = await query("insert into adam_classes(name) values ('Arquitectura demo') returning id");
  for (let n = 2; n < people.length; n++) {
    await query("insert into adam_teacher_records(academic_class_id,name,email,course,sessions,absences) values ($1,$2,$3,'Asignación',8,2)",
      [course, `Estudiante ${n}`, `fixture${n}@urp.edu.pe`]);
  }
  const roster = await query('select id,email from adam_teacher_records where academic_class_id=$1 order by email', [course]);
  assert.equal(roster.length, 15);
  const record = roster.find(row => row.email === 'fixture2@urp.edu.pe').id;
  const [{ id: task }] = await query("insert into adam_class_posts(academic_class_id,kind,title,due_on) values ($1,'task','Leer patrones',$2) returning id", [course, soon]);
  const [{ id: assessment }] = await query("insert into adam_assessments(academic_class_id,title,weight,assessed_on) values ($1,'Práctica 1',40,$2) returning id", [course, today]);
  const [{ id: project }] = await query("insert into adam_assessments(academic_class_id,title,weight,assessed_on) values ($1,'Proyecto',60,$2) returning id", [course, soon]);
  await assert.rejects(query("insert into adam_assessments(academic_class_id,title,weight,assessed_on) values ($1,'Otro',1,$2)", [course, today]), { code: '23514' });
  const score = value => query('select adam_save_assessment_score($1,$2,$3) as id', [assessment, record, value]);
  await assert.rejects(score(21), { code: '22023' });
  const initial = await score(12);
  assert.deepEqual(await score(8), initial);
  assert.deepEqual(await score(8), initial);
  assert.equal(Number((await query('select grade from adam_teacher_records where id=$1', [record]))[0].grade), 8);
  assert.equal((await query('select level from adam_teacher_alerts where record_id=$1', [record]))[0].level, 'medio');
  await query("insert into adam_student_recommendations(record_id,advice) values ($1,'Repasar patrones')", [record]);
  await query("update adam_class_posts set title='Leer patrones y preparar preguntas' where id=$1", [task]);

  await as('authenticated', student);
  const [{ id: studentCourse }] = await query('select id from adam_courses where academic_class_id=$1', [course]);
  assert.equal((await query('select title from adam_class_posts where id=$1', [task]))[0].title, 'Leer patrones y preparar preguntas');
  assert.deepEqual(await query("update adam_class_posts set title='Modificación ajena' where id=$1 returning id", [task]), []);
  assert.deepEqual(await query('delete from adam_class_posts where id=$1 returning id', [task]), []);
  assert.equal(Number((await query('select score from adam_grades where course_id=$1', [studentCourse]))[0].score), 8);
  const [outcome] = await query('select weight, contribution from adam_chat_outcomes(array[$1]::uuid[])', [studentCourse]);
  assert.equal(Number(outcome.weight), 40);
  assert.equal(Number(outcome.contribution), 3.2);
  assert.equal((await query('select sessions, absences from adam_attendance_for_student()'))[0].absences, 2);
  assert.equal((await query('select advice from adam_recommendations_for_student()'))[0].advice, 'Repasar patrones');

  await as('authenticated', classmate);
  assert.equal((await query('select id from adam_class_posts')).length, 1);
  assert.equal((await query('select id from adam_assessments')).length, 2);
  assert.deepEqual(await query('select * from adam_grades'), []);
  assert.deepEqual(await query('select * from adam_recommendations_for_student()'), []);
  await assert.rejects(score(20), { code: '42501' });

  await as('authenticated', other);
  assert.deepEqual(await query('select * from adam_classes'), []);
  assert.deepEqual(await query('select * from adam_scores_for_teacher($1)', [course]), []);
  await assert.rejects(score(20), { code: '42501' });
  await assert.rejects(query("insert into adam_class_posts(academic_class_id,kind,title,due_on) values ($1,'task','Ajena',$2)", [course, soon]), { code: '42501' });

  await as('authenticated', professor);
  const projectScore = await query('select adam_save_assessment_score($1,$2,14) as id', [project, record]);
  assert.deepEqual(await score(9), initial);
  assert.deepEqual(await query('select adam_save_assessment_score($1,$2,15) as id', [project, record]), projectScore);
  assert.deepEqual(await score(9), initial);
  assert.equal(Number((await query('select grade from adam_teacher_records where id=$1', [record]))[0].grade), 12.6);
  await query("insert into adam_class_posts(academic_class_id,kind,title,due_on,starts_at) values ($1,'exam','Examen de arquitectura',$2,'18:00')", [course, soon]);
  await query('delete from adam_class_posts where id=$1', [task]);
  await as('authenticated', student);
  assert.deepEqual(await query(`select id, score::float8 as score, weight::float8 as weight, assessed_on::text as date
    from adam_grades where course_id=$1 order by assessed_on`, [studentCourse]), [
    { id: initial[0].id, score: 9, weight: 40, date: today },
    { id: projectScore[0].id, score: 15, weight: 60, date: soon },
  ]);
  assert.deepEqual(await query('select * from adam_class_posts where id=$1', [task]), []);
  assert.equal((await query('select event_time::text from adam_student_exam_calendar($1,$1)', [soon]))[0].event_time, '18:00:00');
  await db.exec('reset role');
  const valid = async (start, end) => (await query('select adam_private.study_schedule_available($1,$2) as available', [student,
    JSON.stringify([{ date: soon, start, end }])]))[0].available;
  assert.equal(await valid('18:00', '18:45'), false);
  assert.equal(await valid('19:00', '19:45'), true);

  await as('authenticated', professor);
  const [{ id: synthetic }] = await query(`insert into adam_teacher_records(academic_class_id,name,email,course) values
    ($1,'Registro sintético','adamia.fixture.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa@urp.edu.pe','Arquitectura demo') returning id`, [course]);
  const [{ id: unverified }] = await query(`insert into adam_teacher_records(academic_class_id,name,email,course) values
    ($1,'Registro por verificar','por-verificar@urp.edu.pe','Arquitectura demo') returning id`, [course]);
  const syntheticScore = value => query('select adam_save_assessment_score($1,$2,$3) as id', [assessment, synthetic, value]);
  const syntheticInitial = await syntheticScore(15);
  assert.deepEqual(await syntheticScore(9), syntheticInitial);
  assert.equal(Number((await query('select score from adam_scores_for_teacher($1) where record_id=$2', [course, synthetic]))[0].score), 9);
  assert.equal(Number((await query('select grade from adam_teacher_records where id=$1', [synthetic]))[0].grade), 9);
  assert.equal((await query('select level from adam_teacher_alerts where record_id=$1', [synthetic]))[0].level, 'medio');
  await assert.rejects(query('select adam_save_assessment_score($1,$2,12)', [assessment, unverified]), { code: '22023' });
  await assert.rejects(query('select * from adam_private.roster_assessment_scores'), { code: '42501' });

  await as('authenticated', other);
  assert.deepEqual(await query('select * from adam_scores_for_teacher($1)', [course]), []);
  await assert.rejects(syntheticScore(20), { code: '42501' });
  const remove = (assessmentId, recordId, expected) => query('select adam_remove_assessment_score($1,$2,$3) as removed', [assessmentId, recordId, expected]);
  await assert.rejects(remove(project, record, 15), { code: '42501' });
  await as('authenticated', student);
  assert.deepEqual(await query('select * from adam_scores_for_teacher($1)', [course]), []);
  const [{ version }] = await query('select xmin::text as version from adam_courses where id=$1', [studentCourse]);
  await assert.rejects(remove(project, record, 15), { code: '42501' });
  await as('authenticated', professor);
  await assert.rejects(remove(project, record, 14), { code: '22023' });
  assert.deepEqual(await remove(project, record, 15), [{ removed: true }]);
  assert.deepEqual(await remove(project, record, 15), [{ removed: false }]);
  assert.equal(Number((await query('select grade from adam_teacher_records where id=$1', [record]))[0].grade), 9);
  assert.deepEqual(await remove(assessment, synthetic, 9), [{ removed: true }]);
  assert.equal((await query('select grade from adam_teacher_records where id=$1', [synthetic]))[0].grade, null);
  await as('authenticated', student);
  assert.notEqual((await query('select xmin::text as version from adam_courses where id=$1', [studentCourse]))[0].version, version);
  assert.deepEqual(await query('select id from adam_grades where course_id=$1', [studentCourse]), initial);
});
