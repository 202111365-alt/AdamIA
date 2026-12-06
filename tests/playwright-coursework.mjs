import assert from 'node:assert/strict';

const limaDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());

export default async function checkCoursework(browser, app) {
  const base = process.env.ADAM_TEST_SUPABASE_URL;
  const teacherId = crypto.randomUUID();
  const studentId = crypto.randomUUID();
  const classId = crypto.randomUUID();
  const courseId = crypto.randomUUID();
  const enrollmentId = crypto.randomUUID();
  const assessmentId = crypto.randomUUID();
  const className = 'Arquitectura compartida QA';
  const today = limaDay();
  const posts = [], grades = [];
  const teacher = { id: teacherId, email: 'profesor-qa@urp.edu.pe' };
  const student = { id: studentId, email: 'estudiante-qa@urp.edu.pe' };
  const assessment = { id: assessmentId, academic_class_id: classId, title: 'Práctica de patrones', weight: 40, assessed_on: today };
  const pendingAssessment = { id: crypto.randomUUID(), academic_class_id: classId, title: 'Proyecto de arquitectura', weight: 60, assessed_on: today };
  const records = [{ id: enrollmentId, teacher_id: teacherId, academic_class_id: classId, course: className,
    name: 'Alumno QA', email: student.email, grade: null, sessions: 8, absences: 2, late: 1 }];
  const contexts = [];
  const errors = [];

  async function signIn(person, path) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 880 } });
    contexts.push(context);
    const user = { ...person, aud: 'authenticated', role: 'authenticated', email_confirmed_at: new Date().toISOString(), app_metadata: {}, user_metadata: {} };
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: user.id, exp: expires })).toString('base64url')}.fixture`;
    const session = { access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user };
    await context.routeWebSocket(base.replace(/^https:/, 'wss:') + '/**', () => {});
    await context.route(base + '/**', route => {
      const req = route.request();
      const url = new URL(req.url());
      const table = url.pathname.split('/').at(-1);
      const method = req.method();
      const read = (value, status = 200) => route.fulfill({ status, headers: {
        'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
        'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      }, body: value === undefined ? '' : JSON.stringify(value) });
      if (method === 'OPTIONS') return read(undefined, 204);
      if (table === 'token') return read(session);
      if (table === 'user') return read(user);
      const belongsToTeacher = person.id === teacherId;
      if (table === 'adam_teachers') return read(belongsToTeacher ? [{ user_id: teacherId }] : []);
      if (table === 'adam_teacher_records') return read(belongsToTeacher ? records : []);
      if (table === 'adam_classes') return read([{ id: classId, name: className }]);
      if (table === 'adam_preferences') return read([{ name: 'Alumno QA', theme: 'light', notifications: true,
        passing_grade: 11, chat_academic: true }]);
      if (table === 'adam_courses') return read(belongsToTeacher ? [] : [{ id: courseId, user_id: studentId, academic_class_id: classId,
        name: className, teacher: teacher.email, units: [], favorite: false, description: '' }]);
      if (table === 'adam_attendance_for_student') return read([{ course_id: courseId, sessions: 8, absences: 2, late: 1 }]);
      if (table === 'adam_class_posts') {
        const id = url.searchParams.get('id')?.slice(3);
        if (method !== 'GET' && !belongsToTeacher) return read([], 403);
        if (method === 'POST') {
          const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...req.postDataJSON() };
          posts.push(row);
          return read({ id: row.id }, 201);
        }
        if (method === 'PATCH') {
          Object.assign(posts.find(row => row.id === id), req.postDataJSON());
          return read({ id });
        }
        if (method === 'DELETE') {
          posts.splice(posts.findIndex(row => row.id === id), 1);
          return read({ id });
        }
        return read(posts);
      }
      if (table === 'adam_assessments') return read([assessment, pendingAssessment]);
      if (table === 'adam_scores_for_teacher') return read(grades.map(row => ({ record_id: enrollmentId, assessment_id: assessmentId, score: row.score })));
      if (table === 'adam_grades') return read(belongsToTeacher ? [] : grades);
      if (table === 'adam_save_assessment_score') {
        const sent = req.postDataJSON();
        assert.equal(sent.requested_assessment, assessmentId);
        assert.equal(sent.requested_record, enrollmentId);
        const row = { id: assessmentId, user_id: studentId, course_id: courseId, assessment_id: assessmentId,
          score: sent.requested_score, weight: 40, title: assessment.title, assessed_on: today };
        grades.splice(0, grades.length, row);
        records[0].grade = sent.requested_score;
        return read(row.id);
      }
      return read([]);
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(app + path);
    await page.getByLabel('Correo institucional').fill(person.email);
    await page.getByLabel('Contraseña', { exact: true }).fill('Solo-fixture-9!');
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    return page;
  }

  try {
    const doc = await signIn(teacher, '/docente/acceso');
    await doc.getByRole('link', { name: 'Gestión académica', exact: true }).click();
    await doc.getByRole('button', { name: 'Nueva publicación' }).click();
    await doc.getByLabel('Título de publicación').fill('Tarea de patrones QA');
    await doc.getByLabel('Descripción').fill('Identifica dos patrones y justifica su uso.');
    await doc.getByRole('button', { name: 'Publicar', exact: true }).click();
    await doc.getByText('Publicación creada.', { exact: true }).waitFor();
    const alum = await signIn(student, '/tareas');
    await alum.getByText('Tarea de patrones QA', { exact: true }).waitFor();
    await alum.getByText('Identifica dos patrones y justifica su uso.', { exact: true }).waitFor();
    await alum.goto(app + `/calendario?fecha=${today}`);
    await alum.getByRole('button', { name: /Tarea de patrones QA/ }).first().click();
    const event = alum.getByRole('dialog', { name: 'Tarea de patrones QA' });
    await event.getByText(/Publicación docente/).waitFor();
    assert.equal(await event.getByRole('button', { name: 'Eliminar evento' }).count(), 0);
    await doc.getByRole('button', { name: 'Editar Tarea de patrones QA', exact: true }).click();
    await doc.getByLabel('Título de publicación').fill('Tarea revisada QA');
    await doc.getByRole('button', { name: 'Guardar publicación', exact: true }).click();
    await doc.getByText('Publicación actualizada.', { exact: true }).waitFor();
    await alum.goto(app + '/tareas');
    await alum.getByText('Tarea revisada QA', { exact: true }).waitFor();

    await doc.getByLabel('Alumno a calificar').selectOption(enrollmentId);
    await doc.getByLabel('Evaluación', { exact: true }).selectOption(assessmentId);
    await doc.getByLabel('Nota sobre 20').fill('8');
    await doc.getByRole('button', { name: 'Guardar calificación' }).click();
    await doc.getByText('Calificación guardada.', { exact: true }).waitFor();
    await alum.goto(app + '/notas');
    const row = alum.getByRole('row', { name: /Práctica de patrones/ });
    await row.getByText('8/20', { exact: true }).waitFor();
    await row.getByText('40 %', { exact: true }).waitFor();
    await alum.getByRole('row', { name: /Proyecto de arquitectura/ }).getByText('Pendiente', { exact: true }).waitFor();
    for (const width of [1440, 768, 390]) {
      await alum.setViewportSize({ width, height: 880 });
      assert.ok(await alum.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await alum.screenshot({ path: `.playwright-mcp/adamia-calificaciones-${width}.png` });
    }
    await doc.getByRole('button', { name: 'Eliminar Tarea revisada QA', exact: true }).click();
    await doc.getByRole('button', { name: 'Eliminar publicación', exact: true }).click();
    await doc.getByText('Publicación eliminada.', { exact: true }).waitFor();
    await alum.goto(app + `/calendario?fecha=${today}`);
    await alum.getByRole('heading', { name: 'Calendario académico' }).waitFor();
    assert.equal(await alum.getByRole('button', { name: /Tarea revisada QA/ }).count(), 0);
    assert.deepEqual(errors, []);
  } finally { await Promise.all(contexts.map(context => context.close())); }
}
