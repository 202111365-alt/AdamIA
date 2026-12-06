import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';

export const project = 'https://ifsckqkuejbgtrjscugh.supabase.co';

export function read({ data, error }, label) {
  if (error) throw new Error(`${label} · ${error.code || error.status || error.name || 'fallo'}`);
  return data;
}

export async function demoAccounts() {
  const env = parseEnv(await readFile('.env.local', 'utf8'));
  assert.equal(env.VITE_SUPABASE_URL, project, 'Configura el Supabase original de AdamIA.');
  const open = async (file, group) => {
    const values = parseEnv(await readFile(file, 'utf8'));
    const login = async (role, teacher) => {
      const email = values[role + '_CORREO'];
      const password = values[role + '_CONTRASENA'];
      assert.ok(email?.startsWith(`adamia.${group}.`) && email.endsWith('@urp.edu.pe') && password,
        'Configura las credenciales locales de una cuenta sintética existente.');
      const db = createClient(project, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      const { user } = read(await db.auth.signInWithPassword({ email, password }), `Acceso ${group} ${role}`);
      assert.ok(user.email_confirmed_at, 'La cuenta de demostración debe estar verificada.');
      const authorization = read(await db.from('adam_teachers').select('user_id').eq('user_id', user.id), 'Consultar rol');
      assert.equal(authorization.length === 1, teacher, 'El rol de la cuenta no coincide con el archivo privado.');
      return { db, user, email, password };
    };
    return await Promise.all([login('DOCENTE', true), login('ESTUDIANTE', false)]);
  };
  const [[teacher, student], [secondTeacher, peer]] = await Promise.all([
    open('.env.adam-demo.local', 'demo'), open('.env.adam-demo-expo.local', 'expo'),
  ]);
  assert.equal(new Set([teacher, student, secondTeacher, peer].map(account => account.user.id)).size, 4);
  return { teacher, student, secondTeacher, peer };
}

export async function activeEnrollments(account) {
  const courses = read(await account.db.from('adam_courses').select('id,name,academic_class_id,teacher_record_id')
    .eq('user_id', account.user.id).eq('assignment_active', true), 'Leer las matrículas activas');
  assert.ok(courses.length >= 3 && courses.length <= 6, 'Cada estudiante de demostración debe tener de 3 a 6 matrículas.');
  return courses;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { teacher, student, secondTeacher, peer } = await demoAccounts();
  for (const [label, doc, alum] of [['Demo', teacher, student], ['Expo', secondTeacher, peer]]) {
    const classes = read(await doc.db.from('adam_classes').select('id').eq('teacher_id', doc.user.id), 'Leer cursos docentes');
    const courses = await activeEnrollments(alum);
    const totals = await Promise.all([
      alum.db.from('adam_grades').select('id', { count: 'exact', head: true }).in('course_id', courses.map(course => course.id)),
      alum.db.from('adam_class_posts').select('kind').in('academic_class_id', courses.flatMap(course => course.academic_class_id ? [course.academic_class_id] : [])),
      alum.db.rpc('adam_attendance_for_student'), alum.db.rpc('adam_recommendations_for_student'),
    ]);
    const [, posts, attendance, recommendations] = totals.map((result, index) => read(result, `Consultar historial ${index + 1}`));
    assert.ok(classes.length > 0 && totals[0].count > 0 && attendance.some(row => row.sessions > 0) && recommendations.length > 0);
    assert.deepEqual([...new Set(posts.map(post => post.kind))].sort(), ['announcement', 'exam', 'material', 'task']);
    console.log(`${label}: docente y estudiante verificados, ${classes.length} cursos propios, ${courses.length} matrículas, ${totals[0].count} notas, asistencia, recomendaciones y cuatro tipos de publicación.`);
  }
}
