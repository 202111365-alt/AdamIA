// Opt-in audit against the configured Supabase project, using an existing OTP session
// in a dedicated local Chrome profile with remote debugging enabled.
const origin = 'http://127.0.0.1:5173';

async function audit() {
  const { supabase: db } = await import('/src/supabase.ts');
  const { academicRepository: repo, loadAcademicData } = await import('/src/academic/repository.ts');
  const { createClient } = await import('/node_modules/.vite/deps/@supabase_supabase-js.js');
  const authenticated = await db.auth.getUser();
  const user = authenticated.data.user;
  if (authenticated.error || !user?.email?.toLowerCase().endsWith('@urp.edu.pe')) return { status: 'OTP requerido' };
  const anon = createClient(db.supabaseUrl, db.supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  // Invalid input exercises the API signature and its guard without creating a QR request.
  const qrProbe = await anon.rpc('adam_qr_start', { device_proof: '', approval_code: '' });
  const qrMigration = { invalidInputRejected: qrProbe.error?.code === '22023', code: qrProbe.error?.code || null };
  const identifier = crypto.randomUUID();
  const title = `Auditoría temporal AdamIA ${identifier.slice(0, 8)}`;
  const ids = Object.fromEntries(['course', 'task', 'event', 'resource', 'grade', 'study'].map(table => [table, crypto.randomUUID()]));
  const results = [];
  function check(condition) { if (!condition) throw new Error('Resultado inesperado'); }
  async function read(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  }
  async function step(name, work) {
    try { await work(); results.push({ name, ok: true }); }
    catch (error) { results.push({ name, ok: false, code: error?.code || 'assertion',
      kind: (error?.message || '').includes('ADAM_PESO_MAXIMO') ? 'peso' : (error?.message || '').includes('ADAM_REGISTRO_NO_DISPONIBLE') ? 'sin fila' : undefined }); }
  }
  const fetchRow = (table, id) => read(db.from(`adam_${table}`).select('*').eq('id', id).maybeSingle());
  const due = '2034-01-20';
  const course = { id: ids.course, name: title, color: '#778c46', teacher: '', favorite: false, description: '', units: ['Uno'], progress: 0, grade: null };
  const task = { id: ids.task, courseId: ids.course, title, due, priority: 'Alta', status: 'Pendiente', progress: 0 };
  const event = { id: ids.event, courseId: ids.course, title, date: due, time: '14:00', type: 'Examen' };
  const resource = { id: ids.resource, courseId: ids.course, title, type: 'Nota', content: 'Apunte temporal', favorite: false };
  const grade = { id: ids.grade, courseId: ids.course, title, score: 0, weight: 65.5, assessedOn: '2025-01-02' };
  const study = { id: ids.study, date: '2025-01-02', minutes: 30 };
  let thread, reminder;
  try {
    await step('Perfil y preferencias existentes, lectura con JWT institucional', async () => {
      const profile = (await loadAcademicData(user)).profile;
      const row = await read(db.from('adam_preferences').select('*').eq('user_id', user.id).maybeSingle());
      check(row && profile.name === row.name && profile.theme === row.theme);
      await repo.updateProfile(user.id, { passingGrade: profile.passingGrade });
      const after = await read(db.from('adam_preferences').select('*').eq('user_id', user.id).single());
      check(JSON.stringify(after) === JSON.stringify(row));
    });
    await step('Curso, creación, lectura y edición', async () => {
      await repo.saveCourse(course); check((await fetchRow('courses', ids.course)).name === title);
      await repo.saveCourse({ ...course, name: `${title} editado`, favorite: true });
      check((await fetchRow('courses', ids.course)).favorite);
    });
    await step('Tarea y calendario, creación y sincronización de título y fecha', async () => {
      await repo.saveTask(task);
      check((await fetchRow('tasks', ids.task)).due === due);
      const linked = () => read(db.from('adam_events').select('*').eq('task_id', ids.task).single());
      check((await linked()).title === title);
      const newDue = '2034-01-21';
      await repo.saveTask({ ...task, due: newDue, title: `${title} editado`, status: 'Completada', progress: 100 });
      const sync = await linked();
      check(sync.date === newDue && sync.title === `${title} editado`);
      check((await fetchRow('tasks', ids.task)).progress === 100);
    });
    await step('Recordatorio, programación, reprogramación y descarte', async () => {
      await repo.saveReminder({ taskId: ids.task, remindAt: '2034-01-19T13:00:00Z' });
      const query = () => read(db.from('adam_reminders').select('*').eq('task_id', ids.task).single());
      reminder = (await query()).id;
      await repo.saveReminder({ taskId: ids.task, remindAt: '2034-01-20T13:00:00Z' });
      check((await query()).remind_at.startsWith('2034-01-20T13:00') && (await query()).id === reminder);
      await repo.dismissReminder(reminder);
      check(Boolean((await query()).dismissed_at));
    });
    await step('Evento manual, creación, edición, consulta y eliminación', async () => {
      await repo.saveEvent(event);
      check((await fetchRow('events', ids.event)).date === due);
      await repo.saveEvent({ ...event, time: '15:30' });
      check((await fetchRow('events', ids.event)).time.startsWith('15:30'));
      await repo.deleteEvent(ids.event);
      check(!(await fetchRow('events', ids.event)));
    });
    await step('Recurso, creación, edición, consulta y eliminación', async () => {
      await repo.saveResource(resource);
      check((await fetchRow('resources', ids.resource)).content === resource.content);
      await repo.saveResource({ ...resource, content: 'Editado' });
      check((await fetchRow('resources', ids.resource)).content === 'Editado');
      await repo.deleteResource(ids.resource);
      check(!(await fetchRow('resources', ids.resource)));
    });
    await step('Nota, cero, reemplazo en la misma fila y rechazo de peso >100%', async () => {
      await repo.saveGrade(grade); check(Number((await fetchRow('grades', ids.grade)).score) === 0);
      await repo.saveGrade({ ...grade, score: 17.5 });
      const data = await loadAcademicData(user);
      check(data.courses.find(item => item.id === ids.course)?.grade === 17.5);
      const excessive = { ...grade, id: crypto.randomUUID(), weight: 35 };
      try { await repo.saveGrade(excessive); throw new Error('Peso aceptado'); }
      catch (error) { check((error?.message || '').includes('ADAM_PESO_MAXIMO')); }
      await repo.deleteGrade(ids.grade);
      check(!(await fetchRow('grades', ids.grade)));
    });
    await step('Sesión de estudio, creación, edición, consulta y eliminación', async () => {
      await repo.saveStudy(study); check((await fetchRow('study_sessions', ids.study)).minutes === 30);
      await repo.saveStudy({ ...study, minutes: 42 });
      check((await fetchRow('study_sessions', ids.study)).minutes === 42);
      await repo.deleteStudy(ids.study); check(!(await fetchRow('study_sessions', ids.study)));
    });
    await step('Historial, dos turnos privados conservados en la misma conversación', async () => {
      const first = await repo.saveMessage(null, title);
      thread = typeof first === 'string' ? first : first.threadId;
      check(first.threadId && first.messageId);
      const next = await repo.saveMessage(thread, 'Seguimiento temporal');
      const data = await loadAcademicData(user);
      check(next.threadId === thread && data.messages.filter(item => item.threadId === thread && item.role === 'user').length === 2);
    });
    await step('Las diez tablas deniegan o filtran el acceso anónimo', async () => {
      const tables = ['preferences', 'courses', 'tasks', 'events', 'resources', 'grades', 'study_sessions', 'reminders', 'threads', 'messages'];
      const queries = await Promise.all(tables.map(table => anon.from(`adam_${table}`).select('user_id').limit(1)));
      check(queries.every(({ data, error }) => data?.length === 0 || error?.code === '42501'));
    });
    await step('Tarea eliminada y evento y recordatorio eliminados en cascada', async () => {
      await repo.deleteTask(ids.task);
      check(!(await fetchRow('tasks', ids.task)));
      check((await read(db.from('adam_events').select('id').eq('task_id', ids.task))).length === 0);
      check((await read(db.from('adam_reminders').select('id').eq('task_id', ids.task))).length === 0);
    });
    await step('Curso eliminado y consultado como ausente', async () => {
      await repo.deleteCourse(ids.course);
      check(!(await fetchRow('courses', ids.course)));
    });
    await step('Conversación eliminada y mensajes eliminados en cascada', async () => {
      check(thread);
      await repo.deleteThread(thread);
      check(!(await fetchRow('threads', thread)));
      check((await read(db.from('adam_messages').select('id').eq('thread_id', thread))).length === 0);
    });
  } finally {
    await step('Limpieza confirmada de todos los registros temporales', async () => {
      const tables = { courses: ids.course, tasks: ids.task, events: ids.event, resources: ids.resource, grades: ids.grade, study_sessions: ids.study };
      if (thread) tables.threads = thread;
      for (const [table, id] of Object.entries(tables)) await read(db.from(`adam_${table}`).delete().eq('id', id));
      for (const [table, id] of Object.entries(tables)) check(!(await fetchRow(table, id)));
    });
  }
  return { status: 'Supabase alojado', qrMigration, results };
}

async function profileFingerprint() {
  const { supabase: db } = await import('/src/supabase.ts');
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return { signedIn: false };
  const { data, error } = await db.from('adam_preferences').select('*').eq('user_id', auth.user.id).single();
  if (error) return { signedIn: true, preferencesAvailable: false };
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)));
  return { signedIn: true, preferencesAvailable: true, fingerprint: Array.from(new Uint8Array(hash)).join(',') };
}

async function closeSession() {
  const { supabase: db } = await import('/src/supabase.ts');
  const { error } = await db.auth.signOut({ scope: 'local' });
  const { data } = await db.auth.getSession();
  return { signedOut: !error && data.session === null };
}

async function evaluate(port, operation) {
  const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json());
  const tab = tabs.find(item => item.type === 'page' && item.url.startsWith(`${origin}/`));
  if (!tab) throw new Error('Abre AdamIA en el perfil dedicado e inicia sesión por OTP.');
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(new Error('Tiempo de auditoría agotado.')); }, 120_000);
    socket.addEventListener('open', () => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: {
      expression: `(${operation.toString()})()`, awaitPromise: true, returnByValue: true,
    } })));
    socket.addEventListener('message', ({ data }) => {
      const response = JSON.parse(data);
      if (response.id !== 1) return;
      clearTimeout(timer);
      socket.close();
      if (response.result?.exceptionDetails || !response.result?.result?.value) reject(new Error('La auditoría no pudo iniciarse en el navegador.'));
      else resolve(response.result.result.value);
    });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Conexión con el navegador de auditoría no disponible.')); });
  });
}

let report;
if (process.argv.includes('--compare')) {
  const [first, second] = await Promise.all([evaluate(9227, profileFingerprint), evaluate(9228, profileFingerprint)]);
  const samePreferences = Boolean(first.fingerprint && first.fingerprint === second.fingerprint);
  report = { status: 'Supabase alojado', results: [{ name: 'Misma cuenta y preferencias en dos perfiles OTP independientes', ok: samePreferences }] };
  if (samePreferences && process.argv.includes('--logout-first')) {
    const { signedOut } = await evaluate(9227, closeSession);
    const remaining = await evaluate(9228, profileFingerprint);
    report.results.push({ name: 'Cierre de sesión del primer perfil y persistencia en el segundo', ok: signedOut && remaining.fingerprint === second.fingerprint });
  }
} else {
  report = await evaluate(9227, audit);
}
console.log(JSON.stringify(report, null, 2));
if (report.status !== 'Supabase alojado' || report.results.some(result => !result.ok)) process.exitCode = 1;
