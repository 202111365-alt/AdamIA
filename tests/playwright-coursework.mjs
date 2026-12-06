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
  const className = 'Arquitectura y Evolución de Software';
  const today = limaDay();
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  const mathCourseId = crypto.randomUUID();
  const mathClassId = crypto.randomUUID();
  const teacher = { id: teacherId, email: 'profesor-qa@urp.edu.pe' };
  const student = { id: studentId, email: 'estudiante-qa@urp.edu.pe' };
  const assessment = { id: assessmentId, academic_class_id: classId, title: 'Práctica de patrones', weight: 40, assessed_on: today };
  const pendingAssessment = { id: crypto.randomUUID(), academic_class_id: classId, title: 'Proyecto de arquitectura', weight: 60, assessed_on: tomorrow };
  const post = { id: crypto.randomUUID(), academic_class_id: classId, kind: 'task', title: 'Tarea de patrones QA',
    description: 'Identifica dos patrones y justifica su uso.', due_on: today, starts_at: null, url: null, created_at: new Date().toISOString() };
  const grade = { id: crypto.randomUUID(), user_id: studentId, course_id: courseId, assessment_id: assessmentId,
    score: 8, weight: 40, title: assessment.title, assessed_on: today };
  const grades = [grade, { id: crypto.randomUUID(), user_id: studentId, course_id: mathCourseId,
    title: 'Control de grafos', score: 3, weight: 5, assessed_on: today }];
  const records = [{ id: enrollmentId, teacher_id: teacherId, academic_class_id: classId, course: className,
    name: 'Alumno QA', email: student.email, grade: 8, sessions: 8, absences: 2, late: 1 },
  { id: crypto.randomUUID(), teacher_id: teacherId, academic_class_id: null, course: 'Taller de Proyectos 2',
    name: 'Alumno QA', email: student.email, grade: 15, sessions: 8, absences: 1, late: 0 }];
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
        name: className, teacher: teacher.email, units: [], favorite: false, description: '' },
      { id: mathCourseId, user_id: studentId, academic_class_id: mathClassId, name: 'Matemática Discreta',
        teacher: teacher.email, units: [], favorite: false, description: '' }]);
      if (table === 'adam_attendance_for_student') return read([{ course_id: courseId, sessions: 8, absences: 2, late: 1 }]);
      if (table === 'adam_class_posts') return read([post]);
      if (table === 'adam_assessments') return read([assessment, pendingAssessment]);
      if (table === 'adam_scores_for_teacher') return read(grades.filter(item => item.course_id === courseId)
        .map(item => ({ record_id: enrollmentId, assessment_id: item.assessment_id, score: item.score })));
      if (table === 'adam_save_assessment_score') {
        const { requested_assessment, requested_record, requested_score } = req.postDataJSON();
        assert.equal(requested_assessment, pendingAssessment.id);
        assert.equal(requested_record, enrollmentId);
        grades.push({ id: crypto.randomUUID(), user_id: studentId, course_id: courseId, assessment_id: pendingAssessment.id,
          title: pendingAssessment.title, score: requested_score, weight: pendingAssessment.weight, assessed_on: tomorrow });
        return read(grades.at(-1).id);
      }
      if (table === 'adam_grades') return read(belongsToTeacher ? [] : grades);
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
    await doc.getByRole('navigation', { name: 'Navegación docente', exact: true }).getByRole('link', { name: 'Mis cursos' }).waitFor();
    await doc.goto(app + `/docente/gestion?curso=${classId}`);
    await doc.waitForURL(app + '/docente/cursos');
    await doc.getByRole('heading', { name: 'Mis cursos', exact: true }).waitFor();
    assert.equal(await doc.getByText('Gestión académica', { exact: true }).count(), 0);
    assert.equal(await doc.getByText('Taller de Proyectos 2', { exact: true }).count(), 0);
    await doc.getByRole('link', { name: new RegExp(className) }).click();
    const activities = await doc.getByRole('link', { name: 'Publicaciones y notas', exact: true }).getAttribute('href');
    await doc.getByRole('link', { name: 'Ver ficha', exact: true }).click();
    await doc.getByRole('heading', { name: 'Historial de evaluaciones' }).waitFor();
    await doc.getByRole('row', { name: /Práctica de patrones/ }).getByText('8/20', { exact: true }).waitFor();
    await doc.setViewportSize({ width: 390, height: 880 });
    await doc.getByRole('button', { name: 'Abrir navegación' }).click();
    const nav = doc.getByRole('dialog', { name: 'Navegación docente' });
    await nav.getByRole('link', { name: 'Mis cursos', exact: true }).waitFor();
    assert.equal(await nav.getByRole('link', { name: 'Gestión académica', exact: true }).count(), 0);
    await doc.screenshot({ path: '.playwright-mcp/adamia-docente-sin-gestion-390.png' });
    const alum = await signIn(student, '/tareas');
    await alum.getByText('Tarea de patrones QA', { exact: true }).waitFor();
    await alum.getByText('Identifica dos patrones y justifica su uso.', { exact: true }).waitFor();
    await alum.goto(app + `/calendario?fecha=${today}`);
    await alum.getByRole('button', { name: /Tarea de patrones QA/ }).first().click();
    const event = alum.getByRole('dialog', { name: 'Tarea de patrones QA' });
    await event.getByText(/Publicación docente/).waitFor();
    assert.equal(await event.getByRole('button', { name: 'Eliminar evento' }).count(), 0);
    await alum.goto(app + `/notas?curso=${courseId}`);
    const row = alum.getByRole('row', { name: /Práctica de patrones/ });
    await row.getByText('8/20', { exact: true }).waitFor();
    await row.getByText('40 %', { exact: true }).waitFor();
    await alum.getByRole('row', { name: /Proyecto de arquitectura/ }).getByText('Pendiente', { exact: true }).waitFor();
    for (const width of [1440, 768, 390]) {
      await alum.setViewportSize({ width, height: 880 });
      assert.ok(await alum.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await alum.screenshot({ path: `.playwright-mcp/adamia-calificaciones-${width}.png` });
    }
    await alum.goto(app + '/progreso');
    const mathFilter = alum.getByRole('checkbox', { name: 'Matemática Discreta', exact: true });
    await mathFilter.uncheck();
    const plotted = alum.locator('.grade-chart .recharts-line-dot');
    await plotted.first().waitFor();
    assert.equal(await plotted.count(), 1);
    await doc.goto(app + activities);
    await doc.getByRole('heading', { name: 'Publicaciones del curso' }).waitFor();
    await doc.getByLabel('Alumno a calificar').selectOption(enrollmentId);
    await doc.getByLabel('Evaluación', { exact: true }).selectOption(pendingAssessment.id);
    await doc.getByLabel('Nota sobre 20').fill('16');
    await doc.getByRole('button', { name: 'Guardar calificación' }).click();
    await doc.getByText('Calificación guardada.', { exact: true }).waitFor();
    await alum.evaluate(() => window.dispatchEvent(new Event('focus')));
    await plotted.nth(1).waitFor();
    assert.equal(await plotted.count(), 2);
    await mathFilter.check();
    await plotted.nth(2).waitFor();
    await alum.screenshot({ path: '.playwright-mcp/adamia-progreso-por-curso-390.png', animations: 'disabled' });
    await alum.goto(app + `/notas?curso=${courseId}`);
    await alum.getByRole('row', { name: /Proyecto de arquitectura/ }).getByText('16/20', { exact: true }).waitFor();
    await alum.locator('.grade-overview').getByText('12.8/20', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await Promise.all(contexts.map(context => context.close())); }
}
