import assert from 'node:assert/strict';

const limaDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());

export default async function checkCoursework(browser, app) {
  const base = process.env.ADAM_TEST_SUPABASE_URL || 'https://adamia-qa.supabase.co';
  const teacherId = crypto.randomUUID();
  const studentId = crypto.randomUUID();
  const classId = crypto.randomUUID();
  const courseId = crypto.randomUUID();
  const enrollmentId = crypto.randomUUID();
  const assessmentId = crypto.randomUUID();
  const className = 'Gestión de Proyectos';
  const today = limaDay();
  const mathCourseId = crypto.randomUUID();
  const mathClassId = crypto.randomUUID();
  const teacher = { id: teacherId, email: 'profesor-qa@urp.edu.pe' };
  const student = { id: studentId, email: 'estudiante-qa@urp.edu.pe' };
  const evaluations = [
    { title: 'Alcance y entregables', score: 16, weight: 20, assessed_on: '2026-11-13' },
    { title: 'Estimación de hitos', score: 17, weight: 25, assessed_on: '2026-11-23' },
    { title: 'Registro de riesgos', score: 19, weight: 25, assessed_on: '2026-12-01' },
    { title: 'Control de hitos y dependencias', score: 18, weight: 10, assessed_on: '2026-12-05' },
  ];
  const assessments = evaluations.map(({ score, ...assessment }, index) => ({ ...assessment,
    id: index === 0 ? assessmentId : crypto.randomUUID(), academic_class_id: classId }));
  const pendingAssessment = { id: crypto.randomUUID(), academic_class_id: classId, title: 'Caso de planificación', weight: 20, assessed_on: '2026-12-13' };
  const post = { id: crypto.randomUUID(), academic_class_id: classId, kind: 'task', title: 'Tarea de patrones QA',
    description: 'Identifica dos patrones y justifica su uso.', due_on: today, starts_at: null, url: null, created_at: new Date().toISOString() };
  const grades = evaluations.map((evaluation, index) => ({ ...evaluation, id: crypto.randomUUID(), user_id: studentId,
    course_id: courseId, assessment_id: assessments[index].id }));
  grades.push({ id: crypto.randomUUID(), user_id: studentId, course_id: mathCourseId,
    title: 'Control de grafos', score: 3, weight: 99.5, assessed_on: '2026-12-05' },
  { id: mathCourseId, user_id: studentId, course_id: mathCourseId,
    title: 'Nota histórica del docente', score: 11, weight: 0, assessed_on: '2026-12-05' });
  const records = [{ id: enrollmentId, teacher_id: teacherId, academic_class_id: classId, course: className,
    name: 'Alumno QA', email: student.email, grade: 17.5, sessions: 8, absences: 2, late: 1 },
  { id: crypto.randomUUID(), teacher_id: teacherId, academic_class_id: null, course: 'Taller de Proyectos 2',
    name: 'Alumno QA', email: student.email, grade: 15, sessions: 8, absences: 1, late: 0 }];
  const contexts = [];
  const recommendations = [];
  const errors = [];
  const teacherCapabilities = { available: true, privateInput: true };
  let notifyGrade;

  async function signIn(person, path) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 880 } });
    contexts.push(context);
    const user = { ...person, aud: 'authenticated', role: 'authenticated', email_confirmed_at: new Date().toISOString(), app_metadata: {}, user_metadata: {} };
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: user.id, exp: expires })).toString('base64url')}.fixture`;
    const session = { access_token: token, refresh_token: 'fixture', expires_at: expires, expires_in: 3600, token_type: 'bearer', user };
    await context.routeWebSocket(base.replace(/^https:/, 'wss:') + '/**', socket => {
      socket.onMessage(message => {
        const [join, ref, topic, event, body] = JSON.parse(String(message));
        if (event === 'heartbeat') socket.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
        if (event !== 'phx_join' || !topic.includes('academic-assignments:')) return;
        const filters = body.config.postgres_changes.map((filter, index) => ({ ...filter, id: index + 1 }));
        socket.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: filters } }]));
        if (person.id === studentId) {
          const binding = filters.find(filter => filter.table === 'adam_grades' && filter.event === 'INSERT');
          assert.equal(binding.filter, `user_id=eq.${studentId}`);
          notifyGrade = newGrade => socket.send(JSON.stringify([join, null, topic, 'postgres_changes', {
            ids: [binding.id], data: { schema: 'public', table: 'adam_grades', type: 'INSERT',
              commit_timestamp: new Date().toISOString(), columns: [], record: newGrade, errors: null },
          }]));
        }
      });
    });
    await context.route(app + '/__adam_teacher_chat', route => {
      assert.equal(route.request().method(), 'GET');
      return route.fulfill({ json: teacherCapabilities });
    });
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
      if (table === 'adam-teacher-chat') {
        assert.equal(method, 'GET');
        return read(teacherCapabilities);
      }
      const belongsToTeacher = person.id === teacherId;
      if (table === 'adam_teachers') return read(belongsToTeacher ? [{ user_id: teacherId }] : []);
      if (table === 'adam_teacher_records') return read(belongsToTeacher ? records : []);
      if (table === 'adam_classes') return read([{ id: classId, name: className }]);
      if (table === 'adam_preferences') return read([{ name: 'Alumno QA', theme: 'light', notifications: true,
        passing_grade: 11, chat_academic: true, chat_consent: true }]);
      if (table === 'adam_courses') return read(belongsToTeacher ? [] : [{ id: courseId, user_id: studentId, academic_class_id: classId,
        name: className, teacher: teacher.email, units: [], favorite: false, description: '' },
      { id: mathCourseId, user_id: studentId, academic_class_id: mathClassId, name: 'Matemática Discreta',
        teacher: teacher.email, units: [], favorite: false, description: '' }]);
      if (table === 'adam_attendance_for_student') return read([{ course_id: courseId, sessions: 8, absences: 2, late: 1 }]);
      if (table === 'adam_student_recommendations') {
        assert.equal(belongsToTeacher, true);
        assert.equal(method, 'POST');
        const fields = req.postDataJSON();
        assert.equal(fields.record_id, enrollmentId);
        recommendations.push({ id: crypto.randomUUID(), course_id: courseId, advice: fields.advice, created_at: new Date().toISOString() });
        return read(undefined, 201);
      }
      if (table === 'adam_recommendations_for_student') return read(belongsToTeacher ? [] : recommendations);
      if (table === 'adam_class_posts') return read([post]);
      if (table === 'adam_assessments') return read([...assessments, pendingAssessment]);
      if (table === 'adam_scores_for_teacher') return read(grades.filter(item => item.course_id === courseId)
        .map(item => ({ record_id: enrollmentId, assessment_id: item.assessment_id, score: item.score })));
      if (table === 'adam_save_assessment_score') {
        const { requested_assessment, requested_record, requested_score } = req.postDataJSON();
        assert.equal(requested_assessment, pendingAssessment.id);
        assert.equal(requested_record, enrollmentId);
        grades.push({ id: crypto.randomUUID(), user_id: studentId, course_id: courseId, assessment_id: pendingAssessment.id,
          title: pendingAssessment.title, score: requested_score, weight: pendingAssessment.weight, assessed_on: pendingAssessment.assessed_on });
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
    await doc.getByRole('row', { name: /Alcance y entregables/ }).getByText('16/20', { exact: true }).waitFor();
    await doc.getByRole('navigation', { name: 'Navegación docente', exact: true }).getByRole('link', { name: 'Asistente IA' }).click();
    await doc.getByLabel('Curso del asistente').selectOption({ label: className });
    await doc.getByRole('checkbox', { name: /Permito compartir los nombres/ }).check();
    await doc.getByLabel('Tu consulta al asistente docente').fill('¿Quién es el mejor estudiante y de dónde sale esa nota?');
    await doc.getByRole('button', { name: 'Enviar consulta' }).click();
    const ranking = doc.locator('.teacher-ai-message.assistant');
    await ranking.getByText('ADAM IA · Análisis de datos', { exact: true }).waitFor();
    await ranking.getByText(/nota actual más alta.*17\.5\/20/).waitFor();
    await ranking.getByText(/padrón docente.*promedio ponderado/).waitFor();
    await ranking.getByRole('link', { name: /Alumno QA/ }).waitFor();
    assert.doesNotMatch(await ranking.innerText(), /Taller de Proyectos 2/);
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
    const dates = ['13 nov', '23 nov', '1 dic', '5 dic'];
    const chartDates = alum.locator('.grade-chart svg text').filter({ hasText: /^\d{1,2} \p{L}+$/u });
    for (const [index, { title, score }] of evaluations.entries()) {
      const row = alum.getByRole('row', { name: new RegExp(title) });
      await row.getByText(`${score}/20`, { exact: true }).waitFor();
      await row.getByText(dates[index], { exact: true }).waitFor();
    }
    await alum.locator('.grade-overview').getByText('80 %', { exact: true }).waitFor();
    await alum.getByRole('row', { name: /Caso de planificación/ }).getByText('Pendiente', { exact: true }).waitFor();
    for (const width of [1440, 768, 390]) {
      await alum.setViewportSize({ width, height: 880 });
      assert.ok(await alum.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await alum.screenshot({ path: `.playwright-mcp/adamia-calificaciones-${width}.png` });
    }
    await alum.setViewportSize({ width: 1440, height: 880 });
    await alum.getByRole('link', { name: 'Mis cursos', exact: true }).first().click();
    const courseProgress = alum.getByRole('progressbar', { name: className, exact: true });
    await courseProgress.waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '80');
    await alum.getByRole('link', { name: 'Mi progreso', exact: true }).first().click();
    await courseProgress.waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '80');
    const mathProgress = alum.getByRole('progressbar', { name: 'Matemática Discreta', exact: true });
    assert.equal(await mathProgress.getAttribute('aria-valuenow'), '99.5');
    const mathFilter = alum.getByRole('checkbox', { name: 'Matemática Discreta', exact: true });
    await mathFilter.uncheck();
    const plotted = alum.locator('.grade-chart .recharts-line-dot');
    await plotted.nth(3).waitFor();
    assert.equal(await plotted.count(), 4);
    await chartDates.first().waitFor();
    assert.deepEqual(await chartDates.allTextContents(), dates);
    const tooltip = alum.locator('.grade-chart .recharts-tooltip-wrapper');
    for (const [index, { score }] of evaluations.entries()) {
      await plotted.nth(index).hover();
      await tooltip.getByText(dates[index], { exact: true }).waitFor();
      await tooltip.getByText(String(score), { exact: true }).waitFor();
    }
    await doc.goto(app + activities);
    await doc.getByRole('heading', { name: 'Publicaciones del curso' }).waitFor();
    await doc.getByLabel('Alumno a calificar').selectOption(enrollmentId);
    await doc.getByLabel('Evaluación', { exact: true }).selectOption(pendingAssessment.id);
    await doc.getByLabel('Nota sobre 20').fill('0');
    await doc.getByRole('button', { name: 'Guardar calificación' }).click();
    await doc.getByText('Calificación guardada.', { exact: true }).waitFor();
    assert.equal(typeof notifyGrade, 'function');
    notifyGrade(grades.at(-1));
    await plotted.nth(4).waitFor();
    assert.equal(await plotted.count(), 5);
    assert.deepEqual(await chartDates.allTextContents(), [...dates, '13 dic']);
    await plotted.nth(4).hover();
    await tooltip.getByText('0', { exact: true }).waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '100');
    await mathFilter.check();
    await plotted.nth(6).waitFor();
    assert.equal(await plotted.count(), 7);
    for (const width of [1440, 768, 390]) {
      await alum.setViewportSize({ width, height: 880 });
      assert.ok(await alum.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `El gráfico desborda a ${width}px`);
      await alum.screenshot({ path: `.playwright-mcp/adamia-progreso-por-curso-${width}.png`, animations: 'disabled' });
    }
    await alum.setViewportSize({ width: 1440, height: 880 });
    await alum.getByRole('link', { name: 'Mis cursos', exact: true }).first().click();
    await courseProgress.waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '100');
    await alum.goto(app + `/notas?curso=${courseId}`);
    const savedRow = alum.getByRole('row', { name: /Caso de planificación/ });
    await savedRow.getByText('0/20', { exact: true }).waitFor();
    await savedRow.getByText('13 dic', { exact: true }).waitFor();
    await alum.locator('.grade-overview').getByText('14/20', { exact: true }).waitFor();
    await alum.locator('.grade-overview').getByText('Meta alcanzada', { exact: true }).waitFor();
    const recommendationForm = doc.locator('.card').filter({
      has: doc.getByRole('heading', { name: 'Recomendación privada', exact: true }),
    }).locator('form');
    await recommendationForm.getByLabel('Destinatario').selectOption(enrollmentId);
    await recommendationForm.getByLabel('Recomendación', { exact: true }).fill('Repasa los criterios de los patrones antes del proyecto.');
    await recommendationForm.getByRole('button', { name: 'Compartir recomendación' }).click();
    await doc.getByText('Recomendación compartida.', { exact: true }).waitFor();
    await alum.goto(app + '/cursos/' + courseId);
    await alum.getByRole('heading', { name: 'Recomendaciones para ti', exact: true }).waitFor();
    await alum.getByText(recommendations[0].advice, { exact: true }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await Promise.all(contexts.map(context => context.close())); }
}
