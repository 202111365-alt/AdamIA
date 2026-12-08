import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { installStorageFixture } from './storage-fixture.mjs';
import { analyzeRisk, defaultRules, reconcileAlerts, validateRecord, validateRules } from '../src/teacher/domain.ts';
import { courseHref, courseKey, dataForCourse, studentHref, summarizeCourses } from '../src/teacher/domain.ts';

test('organiza los cursos sin mezclar alumnos, alertas ni seguimientos de otra sección', () => {
  const base = { teacher_id: 'teacher', name: 'Prueba', email: 'prueba@urp.edu.pe',
    sessions: 10, absences: 0, late: 0, updated_at: '2026-12-03T00:00:00Z' };
  let data = reconcileAlerts({ rules: defaultRules, records: [
    { ...base, id: 'a', course: 'Cálculo II / A', grade: 0 },
    { ...base, id: 'b', course: ' cálculo ii / a ', grade: 14 },
    { ...base, id: 'c', course: 'Cálculo II / B', grade: null },
    { ...base, id: 'd', course: 'Estadística', grade: 9 },
  ], alerts: [], followups: [] });
  data.alerts.find(alert => alert.record_id === 'd').status = 'resuelto';
  data.followups = data.alerts.map(alert => ({ id: alert.record_id, alert_id: alert.id, comment: 'Comentario', action: 'Apoyo', status: alert.status }));
  const courses = summarizeCourses(data);
  assert.equal(courses.length, 3);
  const groupA = courses.find(course => course.key === courseKey('Cálculo II / A'));
  assert.equal(groupA.students, 2);
  assert.equal(groupA.average, 7); // La nota cero sí se incluye; las notas vacías no.
  assert.equal(groupA.activeAlerts, 1);
  assert.equal(courses.find(course => course.name === 'Cálculo II / B').average, null);
  assert.equal(courses.find(course => course.name === 'Estadística').activeAlerts, 0);
  const selected = dataForCourse(data, groupA.key);
  assert.deepEqual(selected.records.map(record => record.id), ['a', 'b']);
  assert.deepEqual(selected.alerts.map(alert => alert.record_id), ['a']);
  assert.deepEqual(selected.followups.map(entry => entry.id), ['a']);
  assert.equal(dataForCourse(data, 'inexistente').records.length, 0);
  assert.equal(dataForCourse(data, 'inexistente').alerts.length, 0);
  assert.equal(dataForCourse(data, 'inexistente').followups.length, 0);
  assert.equal(courseHref('/docente/demo', 'Cálculo II / A'), '/docente/demo/cursos/c%C3%A1lculo%20ii%20%2F%20a');
  assert.equal(studentHref('/docente', data.records[0]), '/docente/cursos/c%C3%A1lculo%20ii%20%2F%20a/estudiantes/a');
});

test('analiza notas, faltas y tardanzas con límites exactos y sin convertir notas vacías en cero', () => {
  const record = { grade: null, sessions: 10, absences: 0, late: 0 };
  assert.equal(analyzeRisk(record, defaultRules).level, 'bajo');
  assert.equal(analyzeRisk({ ...record, grade: 11 }, defaultRules).level, 'bajo');
  assert.equal(analyzeRisk({ ...record, grade: 0 }, defaultRules).level, 'medio');
  assert.equal(analyzeRisk({ ...record, sessions: 0 }, defaultRules).level, 'bajo');
  assert.equal(analyzeRisk({ ...record, absences: 3 }, defaultRules).level, 'medio');
  assert.equal(analyzeRisk({ ...record, late: 3 }, defaultRules).level, 'medio');
  assert.equal(analyzeRisk({ ...record, grade: 10, absences: 3, late: 3 }, defaultRules).level, 'alto');
  assert.throws(() => validateRecord({ ...record, absences: 8, late: 3, name: 'Alumna', email: 'alumna@urp.edu.pe', course: 'Curso' }));
  assert.throws(() => validateRules({ ...defaultRules, absence_percent: 0 }));
  assert.throws(() => validateRules({ ...defaultRules, late_limit: 1.5 }));
});

test('demo conserva el caso y sus comentarios, resuelve al mejorar y reabre ante nuevas señales', () => {
  const record = { id: 'one', teacher_id: 'teacher', name: 'Prueba', email: 'prueba@urp.edu.pe', course: 'Curso',
    grade: 7, sessions: 10, absences: 0, late: 0, updated_at: '2026-12-03T00:00:00Z' };
  let data = reconcileAlerts({ rules: defaultRules, records: [record], alerts: [], followups: [] });
  const alertId = data.alerts[0].id;
  data.alerts[0].status = 'en_seguimiento';
  data = reconcileAlerts({ ...data, records: [{ ...record, grade: 8 }] });
  assert.equal(data.alerts[0].status, 'en_seguimiento');
  data = reconcileAlerts({ ...data, records: [{ ...record, grade: 15 }] });
  assert.equal(data.alerts[0].status, 'resuelto');
  data = reconcileAlerts({ ...data, records: [{ ...record, grade: 15, late: 3 }] });
  assert.equal(data.alerts[0].status, 'pendiente');
  assert.equal(data.alerts[0].id, alertId);
  assert.equal(data.alerts.length, 1);
});

async function openTeacherDatabase(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls; create role supabase_auth_admin;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, banned_until timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `);
  await installStorageFixture(db);
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  for (const filename of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(filename, migrations), 'utf8'));
  return db;
}

test('portal docente: roles, alertas automáticas, seguimiento atómico y aislamiento RLS', async t => {
  const db = await openTeacherDatabase(t);
  const [teacher, otherTeacher, student, unverified] = [1, 2, 3, 4].map(n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
  await db.query(`insert into auth.users values ($1, 'docente@urp.edu.pe', now(), null), ($2, 'otra@urp.edu.pe', now(), null),
    ($3, 'estudiante@urp.edu.pe', now(), null), ($4, 'pendiente@urp.edu.pe', null, null)`, [teacher, otherTeacher, student, unverified]);
  await db.query('insert into public.adam_teachers(user_id) values ($1), ($2), ($3)', [teacher, otherTeacher, unverified]);
  async function as(id, role = 'authenticated') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec('set role ' + role);
  }
  await as(student);
  await assert.rejects(db.query('insert into adam_teachers(user_id) values ($1)', [student]), { code: '42501' });
  assert.deepEqual((await db.query('select * from adam_teachers')).rows, []);
  await assert.rejects(db.query("insert into adam_teacher_records(name,email,course) values ('Nombre','x@urp.edu.pe','Curso')"), { code: '42501' });
  await as(unverified);
  assert.equal((await db.query('select adam_private.teacher_id() as id')).rows[0].id, null);
  await assert.rejects(db.query("insert into adam_teacher_records(name,email,course) values ('Nombre','x@urp.edu.pe','Curso')"), { code: '42501' });
  await as(teacher);
  const record = (await db.query(`insert into adam_teacher_records(name,email,course,grade,sessions,absences,late)
    values ('Alumna','alumna@urp.edu.pe','Estadística',8,10,3,1) returning id`)).rows[0].id;
  let alert = (await db.query('select * from adam_teacher_alerts')).rows[0];
  assert.equal(alert.level, 'alto');
  assert.equal(alert.status, 'pendiente');
  assert.deepEqual(alert.reasons, analyzeRisk({ grade: 8, sessions: 10, absences: 3, late: 1 }, defaultRules).reasons);
  await assert.rejects(db.query("update adam_teacher_alerts set status = 'resuelto'"), { code: '42501' });
  const followup = (await db.query("select adam_teacher_add_followup($1, 'Necesita práctica', 'Tutoría semanal', '2026-12-10', 'en_seguimiento') as id", [alert.id])).rows[0].id;
  assert.ok(followup);
  assert.equal((await db.query('select status from adam_teacher_alerts')).rows[0].status, 'en_seguimiento');
  await assert.rejects(db.query("select adam_teacher_add_followup($1, ' ', 'Tutoría', null, 'resuelto')", [alert.id]), { code: '23514' });
  assert.equal((await db.query('select status from adam_teacher_alerts')).rows[0].status, 'en_seguimiento');
  assert.equal((await db.query('select * from adam_teacher_followups')).rows.length, 1);
  await db.query('update adam_teacher_records set grade = 9 where id = $1', [record]);
  assert.equal((await db.query('select status from adam_teacher_alerts')).rows[0].status, 'en_seguimiento');
  await as(otherTeacher);
  for (const table of ['adam_teacher_records', 'adam_teacher_alerts', 'adam_teacher_followups']) assert.deepEqual((await db.query(`select * from ${table}`)).rows, []);
  assert.equal((await db.query('update adam_teacher_records set grade = 20 where id = $1', [record])).affectedRows, 0);
  await assert.rejects(db.query("select adam_teacher_add_followup($1, 'Ajeno', 'Ajeno', null, 'resuelto')", [alert.id]), { code: '42501' });
  await assert.rejects(db.query("insert into adam_teacher_records(teacher_id,name,email,course) values ($1,'Ajeno','x@urp.edu.pe','Curso')", [teacher]), { code: '42501' });
  await as(student);
  assert.deepEqual((await db.query('select * from adam_teacher_records')).rows, []);
  await assert.rejects(db.query("select adam_teacher_add_followup($1, 'Ajeno', 'Ajeno', null, 'resuelto')", [alert.id]), { code: '42501' });
  await as('', 'anon');
  await assert.rejects(db.query('select * from adam_teacher_records'), { code: '42501' });
  await as(teacher);
  await db.query('update adam_teacher_records set grade = 15, absences = 0, late = 0 where id = $1', [record]);
  alert = (await db.query('select * from adam_teacher_alerts')).rows[0];
  assert.equal(alert.level, 'bajo');
  assert.equal(alert.status, 'resuelto');
  await assert.rejects(db.query("select adam_teacher_add_followup($1, 'Reabrir', 'Reabrir', null, 'pendiente')", [alert.id]), { code: '22023' });
  await db.query('insert into adam_teacher_rules(teacher_id,min_grade) values ($1,16)', [teacher]);
  assert.equal((await db.query('select * from adam_teacher_alerts')).rows[0].status, 'pendiente');
  assert.equal((await db.query('select * from adam_teacher_alerts')).rows[0].id, alert.id);
  assert.equal((await db.query('select * from adam_teacher_followups')).rows.length, 1);
  await db.query('update adam_teacher_rules set min_grade = 11 where teacher_id = $1', [teacher]);
  await assert.rejects(db.query("insert into adam_teacher_records(name,email,course) values ('Ajeno','x@example.org','Curso')"), { code: '23514' });
  await assert.rejects(db.query('update adam_teacher_records set absences = 9, late = 3 where id = $1', [record]), { code: '23514' });
  await assert.rejects(db.query("insert into adam_teacher_records(name,email,course) values ('Duplicado','ALUMNA@urp.edu.pe','estadística')"), { code: '23505' });
  // Una asignación previa a la verificación aparece al confirmar el correo.
  const assignment = (await db.query(`insert into adam_teacher_records(name,email,course,grade)
    values ('Estudiante', 'PENDIENTE@urp.edu.pe', 'Física', 0) returning id`)).rows[0].id;
  await as(unverified);
  assert.deepEqual((await db.query('select id from adam_courses')).rows, []);
  await db.exec('reset role');
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [unverified]);
  await as(unverified);
  const classId = (await db.query("select id from adam_courses where name = 'Física'")).rows[0].id;
  assert.equal(Number((await db.query('select score from adam_grades')).rows[0].score), 0);
  await db.query('update adam_courses set favorite = true where id = $1', [classId]);
  await assert.rejects(db.query("update adam_courses set name = 'Curso inventado'"), { code: '42501' });
  await assert.rejects(db.query('delete from adam_grades'), { code: '42501' });
  await as(student);
  assert.deepEqual((await db.query('select id from adam_courses')).rows, []);
  assert.deepEqual((await db.query('select id from adam_grades')).rows, []);
  await as(teacher);
  assert.deepEqual((await db.query('select * from adam_courses')).rows, []);
  await db.query("update adam_teacher_records set grade = 18, course = 'Física II' where id = $1", [assignment]);
  await assert.rejects(db.query("update adam_teacher_records set email = 'estudiante@urp.edu.pe' where id = $1", [assignment]), { code: '23514' });
  await as(unverified);
  assert.deepEqual((await db.query('select id, name, favorite from adam_courses')).rows, [{ id: classId, name: 'Física II', favorite: true }]);
  assert.equal(Number((await db.query('select score from adam_grades')).rows[0].score), 18);
  await as(teacher);
  await db.query('update adam_teacher_records set grade = null where id = $1', [assignment]);
  await as(unverified);
  assert.deepEqual((await db.query('select id from adam_grades')).rows, []);
  await as(teacher);
  for (let i = 0; i < 6; i++) assert.equal((await db.query('select adam_teacher_claim_ai() as allowed')).rows[0].allowed, true);
  assert.equal((await db.query('select adam_teacher_claim_ai() as allowed')).rows[0].allowed, false);
  await as(student);
  await assert.rejects(db.query('select adam_teacher_claim_ai()'), { code: '42501' });
  await as(otherTeacher);
  assert.equal((await db.query('select adam_teacher_claim_ai() as allowed')).rows[0].allowed, true);
  await db.exec('reset role');
  await db.query('delete from adam_teachers where user_id = $1', [teacher]);
  await as(unverified);
  assert.deepEqual((await db.query('select id from adam_courses')).rows, []);
  await as(teacher);
  assert.equal((await db.query('select adam_private.teacher_id() as id')).rows[0].id, null);
  assert.deepEqual((await db.query('select * from adam_teacher_records')).rows, []);
});

test('la carga inicial asigna tres cursos y conserva las notas editadas al repetirse', async t => {
  const db = await openTeacherDatabase(t);
  const teacher = crypto.randomUUID();
  const student = crypto.randomUUID();
  const classmate = crypto.randomUUID();
  const aliasOwner = crypto.randomUUID();
  await db.query(`insert into auth.users values
    ($1, '202411192@urp.edu.pe', null, null), ($2, '202411190@urp.edu.pe', null, null),
    ($3, '202111365@urp.edu.pe', now(), null), ($4, '202152813@urp.edu.pe', now(), null)`, [teacher, student, classmate, aliasOwner]);
  const seed = await readFile(new URL('../supabase/fixtures/padron-sebastian-madrid.sql', import.meta.url), 'utf8');
  await db.exec(seed);

  const rosterCount = async () => (await db.query(`
    select course, count(*)::int as students
    from public.adam_teacher_records where teacher_id = $1 group by course order by course`, [teacher])).rows;
  const expectedRoster = [
    { course: 'Arquitectura y Evolución de Software', students: 15 },
    { course: 'Matemática Discreta', students: 15 },
    { course: 'Taller de Proyectos 2', students: 15 },
  ];
  assert.deepEqual(await rosterCount(), expectedRoster);
  const assigned = await db.query('select count(*)::int as courses from public.adam_courses where user_id = $1 and assignment_active', [classmate]);
  assert.equal(assigned.rows[0].courses, 3);
  const aliasAssignments = await db.query('select count(*)::int as courses from public.adam_courses where user_id = $1', [aliasOwner]);
  assert.equal(aliasAssignments.rows[0].courses, 0);
  const visible = await db.query(`
    select count(distinct display_email)::int as aliases, count(*) filter (where name like '% (ejemplo)')::int as labels
    from public.adam_teacher_records where teacher_id = $1`, [teacher]);
  assert.deepEqual(visible.rows[0], { aliases: 39, labels: 0 });
  const examples = (await db.query(`
    select course, count(*)::int as students, count(distinct grade)::int as grades
    from public.adam_teacher_records
    where teacher_id = $1 and email like 'adamia.fixture.91bc7deb42a74c94b3f0d28bef1c%@urp.edu.pe'
    group by course order by course`, [teacher])).rows;
  assert.deepEqual(examples, expectedRoster.map(({ course }) => ({ course, students: 11, grades: 11 })));
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [teacher]);
  await db.exec('set role authenticated');
  assert.equal((await db.query('select adam_private.teacher_id() as id')).rows[0].id, null);
  await db.exec('reset role');
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [teacher]);
  await db.exec('set role authenticated');
  assert.equal((await db.query('select adam_private.teacher_id() as id')).rows[0].id, teacher);
  await db.exec('reset role');
  assert.equal((await db.query('select name from public.adam_preferences where user_id = $1', [student])).rows[0].name, 'Sebastian Madrid');
  assert.equal((await db.query('select id from public.adam_courses where user_id = $1', [student])).rows.length, 0);
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [student]);

  const grades = async () => (await db.query(`
    select c.name, g.score::int from public.adam_courses c join public.adam_grades g on g.course_id = c.id
    where c.user_id = $1 and c.assignment_active order by c.name`, [student])).rows;
  const initial = [
    { name: 'Arquitectura y Evolución de Software', score: 18 },
    { name: 'Matemática Discreta', score: 16 },
    { name: 'Taller de Proyectos 2', score: 17 },
  ];
  assert.deepEqual(await grades(), initial);
  await db.query(`update public.adam_teacher_records set grade = 19
    where teacher_id = $1 and email = '202411190@urp.edu.pe' and course = 'Arquitectura y Evolución de Software'`, [teacher]);
  await db.query(`update public.adam_teacher_records set grade = 14, name = name || ' (ejemplo)'
    where teacher_id = $1 and email = 'adamia.fixture.28e0177850144d1780897f6452784434@urp.edu.pe'`, [teacher]);
  await db.exec(seed);
  assert.deepEqual(await rosterCount(), expectedRoster);
  assert.deepEqual(await grades(), [{ ...initial[0], score: 19 }, ...initial.slice(1)]);
  const cleaned = await db.query(`select name, grade::int from public.adam_teacher_records
    where teacher_id = $1 and email = 'adamia.fixture.28e0177850144d1780897f6452784434@urp.edu.pe'`, [teacher]);
  assert.deepEqual(cleaned.rows[0], { name: 'Lucía Torres', grade: 14 });
});
