import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const project = 'https://ifsckqkuejbgtrjscugh.supabase.co';
const synthesised = Array.from({ length: 11 }, (_, index) => String(index + 5).padStart(2, '0'));
const accessFile = '.env.adam-sustentacion.local';
const demoMarker = 'sustentacion-adamia';
const className = 'Demo · Arquitectura y Evolución de Software';
const env = process.env;
const teacherEmail = env.ADAM_DEMO_DOCENTE;
const secondaryTeacher = env.ADAM_DEMO_SEGUNDO_DOCENTE;
const currentStudents = (env.ADAM_DEMO_ALUMNOS_EXISTENTES ?? '').split(',').map(email => email.trim().toLowerCase());
const emailsToKeep = [teacherEmail, secondaryTeacher, ...currentStudents];
assert.equal(env.VITE_SUPABASE_URL, project, 'Selecciona el proyecto original de AdamIA.');
assert.ok(process.argv.includes('--aplicar') && env.ADAM_DEMO_APROBADA === 'true', 'Se requiere autorización para preparar la matrícula de demostración.');
assert.ok(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY, 'Falta la credencial de servidor local.');
assert.ok(currentStudents.length === 4 && new Set(emailsToKeep).size === 6
  && emailsToKeep.every(email => email && /^[^@\s]+@urp\.edu\.pe$/.test(email)), 'Configura las seis cuentas verificadas en el padrón local.');
const admin = createClient(project, env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

function checked(result, operation) {
  if (result.error) throw new Error(`${operation} · ${result.error.code || result.error.status || 'fallo'}`);
  return result.data;
}

const classes = checked(await admin.from('adam_classes').select('id').limit(1), 'Comprobar migración de cursos');
assert.ok(Array.isArray(classes));
const users = new Map();
for (let page = 1; ; page++) {
  const listing = checked(await admin.auth.admin.listUsers({ page, perPage: 100 }), 'Consultar cuentas existentes');
  for (const user of listing.users) if (user.email) users.set(user.email.toLowerCase(), user);
  if (listing.users.length < 100 || page >= listing.lastPage) break;
}

const membership = checked(await admin.from('adam_teachers').select('user_id'), 'Consultar roles docentes');
const teacherIds = new Set(membership.map(row => row.user_id));
for (const email of [teacherEmail, secondaryTeacher]) {
  const user = users.get(email);
  assert.ok(user?.email_confirmed_at && teacherIds.has(user.id), `Rol docente pendiente en ${email}`);
}
for (const email of currentStudents) {
  const user = users.get(email);
  assert.ok(user?.email_confirmed_at && !teacherIds.has(user.id), 'Una de las cuentas estudiantiles del padrón local no está verificada.');
}

let demoSecrets;
try { demoSecrets = await readFile(accessFile, 'utf8'); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  assert.ok(!synthesised.some(i => users.has(`adamia.demo.sustentacion.${i}@urp.edu.pe`)),
    'Falta el archivo de claves de las cuentas sintéticas existentes. Recupera ese archivo antes de repetir la siembra.');
  const lines = ['# Accesos sintéticos de sustentación. Usar inicio de sesión por contraseña.'];
  for (const i of synthesised) {
    lines.push(`ALUMNO_${i}_CORREO=adamia.demo.sustentacion.${i}@urp.edu.pe`,
      `ALUMNO_${i}_CONTRASENA=${randomBytes(24).toString('base64url')}!aA9`);
  }
  demoSecrets = lines.join('\n') + '\n';
  await writeFile(accessFile, demoSecrets, { flag: 'wx', mode: 0o600 });
}
const values = new Map(demoSecrets.split(/\r?\n/).filter(line => /^[A-Z_0-9]+=/.test(line)).map(line => {
  const separator = line.indexOf('=');
  return [line.slice(0, separator), line.slice(separator + 1)];
}));

const roster = currentStudents.map((email, index) => ({ email, name: `Estudiante Demo ${String(index + 1).padStart(2, '0')}` }));
for (const i of synthesised) {
  const email = `adamia.demo.sustentacion.${i}@urp.edu.pe`;
  const password = values.get(`ALUMNO_${i}_CONTRASENA`);
  assert.ok(values.get(`ALUMNO_${i}_CORREO`) === email && password?.length >= 24, 'Revisa el archivo local de cuentas sintéticas.');
  let user = users.get(email);
  const name = `Estudiante Demo ${i}`;
  if (user) {
    assert.ok(user.email_confirmed_at && user.app_metadata?.adamia_demo === demoMarker && !teacherIds.has(user.id), 'Un correo sintético coincide con una cuenta ajena a esta demostración.');
  } else {
    ({ user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true,
      user_metadata: { full_name: name }, app_metadata: { adamia_demo: demoMarker } }), 'Crear cuenta sintética'));
  }
  checked(await admin.from('adam_preferences').upsert({ user_id: user.id, name, chat_academic: true }, { ignoreDuplicates: true }), 'Preparar perfil sintético');
  roster.push({ email, name });
}

const owner = users.get(teacherEmail).id;
let demoClass = checked(await admin.from('adam_classes').select('id').eq('teacher_id', owner).eq('name', className).maybeSingle(), 'Consultar curso Demo');
if (!demoClass) demoClass = checked(await admin.from('adam_classes').insert({ teacher_id: owner, name: className }).select('id').single(), 'Crear curso Demo');

const existing = checked(await admin.from('adam_teacher_records').select('email').eq('academic_class_id', demoClass.id), 'Consultar matrículas Demo');
const emails = new Set(existing.map(row => row.email));
assert.ok(existing.every(row => roster.some(person => person.email === row.email)), 'El curso Demo contiene matrículas ajenas a esta siembra.');
const missing = roster.filter(row => !emails.has(row.email));
if (missing.length) checked(await admin.from('adam_teacher_records').insert(missing.map(row => ({ ...row, teacher_id: owner,
  course: className, academic_class_id: demoClass.id }))), 'Matricular estudiantes Demo');
const linked = checked(await admin.from('adam_courses').select('id').eq('academic_class_id', demoClass.id).eq('assignment_active', true), 'Verificar matrículas activas');
assert.equal(linked.length, 15);
console.log('Curso Demo verificado con 15 matrículas. Las dos autorizaciones docentes se conservaron.');
