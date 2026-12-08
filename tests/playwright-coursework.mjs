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
  const exam = { ...post, id: crypto.randomUUID(), kind: 'exam', title: 'Examen de planificación QA',
    description: 'Repasa el alcance y los hitos.', starts_at: '14:30:00', created_at: '2026-11-28T18:00:00Z' };
  const material = { ...post, id: crypto.randomUUID(), kind: 'material', title: 'Guía del proyecto QA',
    description: 'Guía para preparar el proyecto.', due_on: null, url: 'https://example.com/guia', created_at: '2026-11-25T18:00:00Z' };
  const mathPost = { ...material, id: crypto.randomUUID(), academic_class_id: mathClassId, kind: 'announcement',
    title: 'Aviso de Matemática QA', description: 'El taller de grafos es en el aula habitual.', url: null };
  const grades = evaluations.map((evaluation, index) => ({ ...evaluation, id: crypto.randomUUID(), user_id: studentId,
    course_id: courseId, assessment_id: assessments[index].id }));
  grades.push({ id: crypto.randomUUID(), user_id: studentId, course_id: mathCourseId,
    title: 'Control de grafos', score: 3, weight: 99.5, assessed_on: '2026-12-05' },
  { id: mathCourseId, user_id: studentId, course_id: mathCourseId,
    title: 'Nota histórica del docente', score: 11, weight: 0, assessed_on: '2026-12-05' });
  const studentCourses = [
    { id: courseId, academic_class_id: classId, name: className, units: ['Planificación y alcance'] },
    { id: mathCourseId, academic_class_id: mathClassId, name: 'Matemática Discreta' },
    ...['Arquitectura y Evolución de Software', 'Diseño de Software', 'Fundamentos de la Nube'].map(name => ({
      id: crypto.randomUUID(), academic_class_id: crypto.randomUUID(), name,
    })),
  ].map(course => ({ units: [], ...course, user_id: studentId, teacher: teacher.email, favorite: false, description: '' }));
  for (const [index, score] of [[2, 15], [3, 0]]) grades.push({ id: crypto.randomUUID(), user_id: studentId,
    course_id: studentCourses[index].id, title: 'Control QA', score, weight: 40, assessed_on: '2026-11-23' });
  const records = [{ id: enrollmentId, teacher_id: teacherId, academic_class_id: classId, course: className,
    name: 'Alumno QA', email: student.email, grade: 17.5, sessions: 8, absences: 2, late: 1 },
  { id: crypto.randomUUID(), teacher_id: teacherId, academic_class_id: null, course: 'Taller de Proyectos 2',
    name: 'Alumno QA', email: student.email, grade: 15, sessions: 8, absences: 1, late: 0 }];
  const contexts = [];
  const recommendations = [];
  const errors = [];
  const initialPosts = [material, post, mathPost, exam];
  const posts = [...initialPosts];
  const followups = [];
  const alert = { id: crypto.randomUUID(), record_id: enrollmentId, teacher_id: teacherId,
    level: 'medio', reasons: ['Porcentaje de faltas elevado'], status: 'pendiente',
    created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  let rules = { min_grade: 11, absence_percent: 25, late_limit: 3 };
  const teacherCapabilities = { available: true, privateInput: true };
  let notifyChange;
  function updateRosterAverage() {
    const evaluated = grades.filter(item => item.course_id === courseId);
    records[0].grade = evaluated.length
      ? evaluated.reduce((sum, item) => sum + item.score * item.weight, 0) / evaluated.reduce((sum, item) => sum + item.weight, 0) : null;
  }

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
          notifyChange = (table, type, record) => {
            const binding = filters.find(filter => filter.table === table && filter.event === type);
            assert.equal(binding.filter, `user_id=eq.${studentId}`);
            socket.send(JSON.stringify([join, null, topic, 'postgres_changes', {
              ids: [binding.id], data: { schema: 'public', table, type, commit_timestamp: new Date().toISOString(), columns: [], record, errors: null },
            }]));
          };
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
        if (method === 'GET') return read(teacherCapabilities);
        assert.equal(person.id, teacherId);
        assert.equal(method, 'POST');
        assert.equal(req.postDataJSON().scope.course, className.toLowerCase());
        return read({}, 429);
      }
      const belongsToTeacher = person.id === teacherId;
      if (table === 'adam_teachers') return read(belongsToTeacher ? [{ user_id: teacherId }] : []);
      if (table === 'adam_teacher_records') {
        assert.equal(belongsToTeacher, true);
        if (method === 'GET') {
          const search = [...url.searchParams].find(([, value]) => value.startsWith('ilike.'));
          return read(search ? records.filter(row => (row[search[0]] ?? '').toLowerCase().includes(search[1].slice(7, -1))) : records);
        }
        assert.equal(method, 'POST');
        const fields = req.postDataJSON();
        assert.equal(fields.academic_class_id, classId);
        const existing = records.find(row => row.id === fields.id);
        if (existing) Object.assign(existing, fields);
        else records.push(fields);
        return read(undefined, 201);
      }
      if (table === 'adam_teacher_rules') {
        if (method === 'GET') return read([rules]);
        const { min_grade, absence_percent, late_limit } = req.postDataJSON();
        rules = { min_grade, absence_percent, late_limit };
        return read(undefined, 201);
      }
      if (table === 'adam_teacher_alerts') return read([alert]);
      if (table === 'adam_teacher_followups') return read(followups);
      if (table === 'adam_teacher_add_followup') {
        const fields = req.postDataJSON();
        assert.equal(fields.requested_alert, alert.id);
        alert.status = fields.next_status;
        followups.push({ id: crypto.randomUUID(), alert_id: alert.id, teacher_id: teacherId, comment: fields.comment_text,
          action: fields.action_text, due_on: fields.due_date, status: alert.status, created_at: new Date().toISOString() });
        return read(null);
      }
      if (table === 'adam_classes') return read([{ id: classId, name: className }]);
      if (table === 'adam_preferences') return read([{ name: 'Alumno QA', theme: 'light', notifications: true,
        passing_grade: 11, chat_academic: true, chat_consent: true }]);
      if (table === 'adam_courses') return read(belongsToTeacher ? [] : studentCourses);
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
      if (table === 'adam_class_posts') {
        if (method === 'GET') return read(belongsToTeacher ? posts.filter(item => `eq.${item.academic_class_id}` === url.searchParams.get('academic_class_id')) : posts);
        assert.equal(belongsToTeacher, true);
        if (method === 'POST') {
          const publication = { ...req.postDataJSON(), id: crypto.randomUUID(), created_at: new Date().toISOString() };
          assert.equal(publication.academic_class_id, classId);
          posts.push(publication);
          return read({ id: publication.id }, 201);
        }
        const index = posts.findIndex(item => `eq.${item.id}` === url.searchParams.get('id'));
        assert.ok(index >= 0);
        assert.equal(url.searchParams.get('academic_class_id'), `eq.${classId}`);
        const { id } = posts[index];
        if (method === 'PATCH') Object.assign(posts[index], req.postDataJSON());
        else {
          assert.equal(method, 'DELETE');
          posts.splice(index, 1);
        }
        return read({ id });
      }
      if (table === 'adam_assessments') {
        if (method === 'POST') return read({ code: '23514', message: 'ADAM_PESO_MAXIMO' }, 400);
        return read([...assessments, pendingAssessment]);
      }
      if (table === 'adam_scores_for_teacher') return read(grades.filter(item => item.course_id === courseId)
        .map(item => ({ record_id: enrollmentId, assessment_id: item.assessment_id, score: item.score })));
      if (table === 'adam_save_assessment_score') {
        const { requested_assessment, requested_record, requested_score } = req.postDataJSON();
        assert.equal(requested_assessment, pendingAssessment.id);
        assert.equal(requested_record, enrollmentId);
        const existing = grades.find(grade => grade.assessment_id === requested_assessment);
        if (existing) existing.score = requested_score;
        else grades.push({ id: crypto.randomUUID(), user_id: studentId, course_id: courseId, assessment_id: pendingAssessment.id,
          title: pendingAssessment.title, score: requested_score, weight: pendingAssessment.weight, assessed_on: pendingAssessment.assessed_on });
        updateRosterAverage();
        return read(grades.at(-1).id);
      }
      if (table === 'adam_remove_assessment_score') {
        assert.equal(person.id, teacherId);
        const { requested_assessment, requested_record, expected_score } = req.postDataJSON();
        assert.equal(requested_record, enrollmentId);
        const index = grades.findIndex(grade => grade.assessment_id === requested_assessment);
        assert.ok(index >= 0);
        assert.equal(grades[index].score, expected_score);
        grades.splice(index, 1);
        updateRosterAverage();
        return read(true);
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
    const teacherNav = doc.getByRole('navigation', { name: 'Navegación docente', exact: true });
    await teacherNav.getByRole('link', { name: 'Mis cursos' }).waitFor();
    await teacherNav.getByRole('link', { name: 'Inicio', exact: true }).click();
    await doc.getByRole('heading', { name: 'Inicio docente' }).waitFor();
    await doc.getByLabel('Filtrar por curso').selectOption(className);
    await doc.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await doc.getByText('Información actualizada.').waitFor();
    await doc.getByRole('button', { name: 'Cerrar aviso' }).click();
    await doc.getByRole('link', { name: /Ver alertas/ }).click();
    await doc.getByRole('heading', { name: 'Alertas de riesgo' }).waitFor();
    const alertStatus = doc.getByRole('group', { name: 'Estado de alertas' });
    await alertStatus.getByRole('button', { name: 'Resueltas', exact: true }).click();
    await doc.getByText('No hay alertas para este filtro.').waitFor();
    await alertStatus.getByRole('button', { name: 'Pendientes', exact: true }).click();
    await doc.locator('.teacher-alert-row').getByText('Alumno QA', { exact: true }).waitFor();
    await teacherNav.getByRole('link', { name: 'Parámetros', exact: true }).click();
    await doc.getByRole('heading', { name: 'Parámetros de riesgo' }).waitFor();
    await doc.getByLabel('Nota mínima (0–20)').fill('12');
    await doc.getByRole('button', { name: 'Guardar y recalcular alertas' }).click();
    await doc.getByText('Cambios guardados. El análisis y las alertas están actualizados.').waitFor();
    assert.equal(rules.min_grade, 12);
    await doc.goto(app + `/docente/gestion?curso=${classId}`);
    await doc.waitForURL(app + '/docente/cursos');
    await doc.getByRole('heading', { name: 'Mis cursos', exact: true }).waitFor();
    assert.equal(await doc.getByText('Gestión académica', { exact: true }).count(), 0);
    assert.equal(await doc.getByText('Taller de Proyectos 2', { exact: true }).count(), 0);
    await doc.getByRole('link', { name: new RegExp(className) }).click();
    const sections = doc.getByRole('navigation', { name: 'Secciones del curso' });
    const activities = await sections.getByRole('link', { name: 'Publicaciones y notas', exact: true }).getAttribute('href');
    await sections.getByRole('link', { name: 'Alertas del curso' }).click();
    await doc.getByRole('heading', { name: 'Alertas de riesgo' }).waitFor();
    await sections.getByRole('link', { name: 'Seguimiento' }).click();
    await doc.getByRole('heading', { name: 'Seguimiento docente' }).waitFor();
    await sections.getByRole('link', { name: 'Estudiantes' }).click();
    const risk = doc.getByLabel('Filtrar por riesgo');
    await risk.selectOption('alto');
    await doc.getByText('No se encontraron estudiantes con estos filtros.').waitFor();
    await risk.selectOption('');
    await doc.getByRole('button', { name: 'Registrar estudiante', exact: true }).click();
    await doc.getByLabel('Nombre completo').fill('Matrícula QA');
    await doc.getByLabel('Correo institucional').fill('matricula-qa@urp.edu.pe');
    await doc.getByRole('button', { name: 'Guardar y analizar' }).click();
    await doc.getByRole('row', { name: /Matrícula QA/ }).waitFor();
    assert.equal(records.find(item => item.name === 'Matrícula QA').grade, null);
    await doc.getByLabel('Buscar estudiante').fill('Alumno QA');
    await doc.getByRole('row', { name: /Matrícula QA/ }).waitFor({ state: 'hidden' });
    await doc.getByRole('link', { name: 'Ver ficha', exact: true }).click();
    await doc.getByRole('heading', { name: 'Historial de evaluaciones' }).waitFor();
    const history = doc.url();
    for (const { title, score, weight } of evaluations) {
      const row = doc.getByRole('row', { name: new RegExp(title) });
      await row.getByText(`${score}/20`, { exact: true }).waitFor();
      await row.getByText(`${weight} %`, { exact: true }).waitFor();
    }
    await doc.getByRole('button', { name: 'Actualizar datos', exact: true }).click();
    await doc.getByLabel('Clases dictadas').fill('9');
    await doc.getByRole('button', { name: 'Guardar y analizar' }).click();
    await doc.getByText('2 de 9 clases', { exact: true }).waitFor();
    await doc.getByLabel('Comentario del profesor').fill('Comentario aislado QA.');
    await doc.getByLabel('Acción de apoyo').fill('Revisión de hitos QA.');
    await doc.getByRole('button', { name: 'Guardar seguimiento' }).click();
    await doc.getByText('Comentario aislado QA.', { exact: true }).waitFor();
    await teacherNav.getByRole('link', { name: 'Seguimiento', exact: true }).click();
    await doc.getByText('Revisión de hitos QA.', { exact: true }).waitFor();
    await teacherNav.getByRole('link', { name: 'Asistente IA' }).click();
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
    await doc.getByLabel('Tu consulta al asistente docente').fill(`Dame un resumen del curso ${className}.`);
    await doc.getByRole('button', { name: 'Enviar consulta' }).click();
    await doc.getByRole('alert').getByText(/Alcanzaste el límite del asistente docente/).waitFor();
    await doc.locator('.teacher-ai-message.assistant').last().getByText('ADAM IA · Análisis de datos', { exact: true }).waitFor();
    await doc.setViewportSize({ width: 390, height: 880 });
    await doc.getByRole('button', { name: 'Abrir navegación' }).click();
    const nav = doc.getByRole('dialog', { name: 'Navegación docente' });
    await nav.getByRole('link', { name: 'Mis cursos', exact: true }).waitFor();
    assert.equal(await nav.getByRole('link', { name: 'Gestión académica', exact: true }).count(), 0);
    await doc.screenshot({ path: '.playwright-mcp/adamia-docente-sin-gestion-390.png' });
    const alum = await signIn(student, '/tareas');
    await alum.getByText('Tarea de patrones QA', { exact: true }).waitFor();
    await alum.getByText('Identifica dos patrones y justifica su uso.', { exact: true }).waitFor();
    const courseUrl = app + '/cursos/' + courseId;
    const publications = alum.locator('.course-posts').filter({ has: alum.getByRole('heading', { name: 'Publicaciones del docente', exact: true }) });
    await alum.goto(courseUrl);
    await publications.getByRole('heading', { name: material.title }).waitFor();
    assert.deepEqual(await publications.getByRole('heading', { level: 3 }).allTextContents(), [post.title, exam.title, material.title]);
    assert.equal(await alum.getByRole('heading', { name: mathPost.title }).count(), 0);
    await publications.getByText(/Fecha del examen.*14:30/).waitFor();
    await alum.getByText('Planificación y alcance', { exact: true }).waitFor();
    assert.equal(await publications.getByRole('link', { name: `Abrir material: ${material.title}` }).getAttribute('href'), material.url);
    assert.equal(await publications.getByRole('link', { name: `Ver en calendario: ${exam.title}` }).getAttribute('href'), `/calendario?fecha=${today}`);
    await publications.getByRole('link', { name: `Ver tarea: ${post.title}` }).click();
    await alum.waitForURL(url => url.pathname === '/tareas' && url.searchParams.get('asignada') === post.id);
    await alum.getByText(post.description, { exact: true }).waitFor();
    await alum.goto(app + '/cursos/' + mathCourseId);
    await publications.getByRole('heading', { name: mathPost.title }).waitFor();
    assert.equal(await publications.getByRole('heading', { name: post.title }).count(), 0);
    await alum.goto(app + '/cursos/' + studentCourses[2].id);
    await publications.getByText('El docente aún no ha publicado en este curso.', { exact: true }).waitFor();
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
    const courseProgress = alum.getByRole('progressbar', { name: `Rendimiento de ${className}`, exact: true });
    await courseProgress.waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '87.5');
    const tiles = alum.locator('.course-tile');
    assert.equal(await tiles.count(), 5);
    const colors = await tiles.locator('.course-symbol').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).color));
    assert.equal(new Set(colors).size, 5);
    const projectsTile = tiles.filter({ hasText: className });
    await projectsTile.getByText('17.5/20', { exact: true }).waitFor();
    await projectsTile.getByText('Peso evaluado 80 %', { exact: true }).waitFor();
    await projectsTile.getByText('Sin tareas personales', { exact: true }).waitFor();
    await tiles.filter({ hasText: 'Diseño de Software' }).getByText('0/20', { exact: true }).waitFor();
    assert.equal(await alum.getByRole('progressbar', { name: 'Rendimiento de Diseño de Software', exact: true }).getAttribute('aria-valuenow'), '0');
    await tiles.filter({ hasText: 'Fundamentos de la Nube' }).getByText('Sin calificaciones', { exact: true }).waitFor();
    assert.equal(await alum.getByRole('progressbar', { name: 'Rendimiento de Fundamentos de la Nube', exact: true }).count(), 0);
    await alum.getByRole('link', { name: 'Mi progreso', exact: true }).first().click();
    await courseProgress.waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '87.5');
    const mathProgress = alum.getByRole('progressbar', { name: 'Rendimiento de Matemática Discreta', exact: true });
    assert.equal(await mathProgress.getAttribute('aria-valuenow'), '15');
    const coursePicker = alum.getByLabel('Curso del gráfico');
    const measure = alum.getByLabel('Datos del gráfico');
    assert.equal(await coursePicker.inputValue(), '');
    const mathFilter = alum.getByRole('checkbox', { name: 'Matemática Discreta', exact: true });
    await coursePicker.selectOption(courseId);
    await alum.waitForURL(url => url.searchParams.get('curso') === courseId);
    const progressRow = alum.locator('.course-progress').filter({ hasText: className });
    await progressRow.getByText('Peso evaluado', { exact: false }).waitFor();
    const progressUrl = alum.url();
    await courseProgress.click();
    await alum.waitForURL(app + '/cursos/' + courseId);
    await alum.getByRole('heading', { name: className, exact: true }).waitFor();
    await alum.getByRole('button', { name: 'Volver a Mi progreso' }).click();
    await alum.waitForURL(progressUrl);
    assert.equal(await mathFilter.isChecked(), false);
    await progressRow.getByText(className, { exact: true }).click();
    await alum.waitForURL(app + '/cursos/' + courseId);
    await alum.goBack();
    await alum.waitForURL(progressUrl);
    assert.equal(await mathFilter.isChecked(), false);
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
    await measure.selectOption('average');
    await alum.waitForURL(url => url.searchParams.get('serie') === 'promedio');
    await plotted.nth(3).hover();
    await tooltip.getByText('17.5', { exact: true }).waitFor();
    await measure.selectOption('scores');
    await alum.waitForURL(url => !url.searchParams.has('serie'));
    await doc.goto(app + activities);
    await doc.getByRole('heading', { name: 'Publicaciones del curso' }).waitFor();
    await doc.getByRole('button', { name: 'Nueva publicación' }).click();
    await doc.getByLabel('Tipo de publicación').selectOption('announcement');
    await doc.getByLabel('Título de publicación').fill('Anuncio temporal QA');
    await doc.getByLabel('Descripción', { exact: true }).fill('Texto de una publicación de prueba.');
    await doc.getByRole('button', { name: 'Publicar', exact: true }).click();
    await doc.getByText('Publicación creada.', { exact: true }).waitFor();
    const publicationView = await alum.context().newPage();
    await publicationView.goto(courseUrl);
    const published = publicationView.getByRole('heading', { name: 'Anuncio temporal QA', exact: true });
    await published.waitFor();
    for (const width of [1440, 768, 390]) {
      await publicationView.setViewportSize({ width, height: 880 });
      assert.ok(await publicationView.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Las publicaciones desbordan a ${width}px`);
      await publicationView.screenshot({ path: `.playwright-mcp/adamia-publicaciones-${width}.png`, animations: 'disabled' });
    }
    await doc.getByRole('button', { name: 'Editar Anuncio temporal QA' }).click();
    await doc.getByLabel('Título de publicación').fill('Anuncio temporal editado QA');
    await doc.getByRole('button', { name: 'Guardar publicación' }).click();
    await doc.getByText('Publicación actualizada.', { exact: true }).waitFor();
    await publicationView.reload();
    const editedPublication = publicationView.getByRole('heading', { name: 'Anuncio temporal editado QA', exact: true });
    await editedPublication.waitFor();
    assert.equal(await published.count(), 0);
    await doc.getByRole('button', { name: 'Eliminar Anuncio temporal editado QA' }).click();
    await doc.getByRole('dialog', { name: 'Eliminar publicación' }).getByRole('button', { name: 'Cancelar' }).click();
    assert.ok(posts.some(item => item.title === 'Anuncio temporal editado QA'));
    await doc.getByRole('button', { name: 'Eliminar Anuncio temporal editado QA' }).click();
    await doc.getByRole('dialog', { name: 'Eliminar publicación' }).getByRole('button', { name: 'Eliminar publicación' }).click();
    await doc.getByText('Publicación eliminada.', { exact: true }).waitFor();
    await publicationView.reload();
    await publicationView.getByRole('heading', { name: post.title, exact: true }).waitFor();
    assert.equal(await editedPublication.count(), 0);
    assert.deepEqual(posts, initialPosts);
    await publicationView.close();
    await doc.getByText('Nueva evaluación', { exact: true }).click();
    await doc.getByLabel('Nombre de la evaluación').fill('Evaluación fuera de peso QA');
    await doc.getByLabel('Ponderación (%)').fill('1');
    await doc.getByRole('button', { name: 'Crear evaluación' }).click();
    await doc.getByRole('alert').getByText('El peso total de las evaluaciones no puede superar el 100 %.').waitFor();
    await doc.getByLabel('Alumno a calificar').selectOption(enrollmentId);
    await doc.getByLabel('Evaluación', { exact: true }).selectOption(pendingAssessment.id);
    await doc.getByLabel('Nota sobre 20').fill('0');
    await doc.getByRole('button', { name: 'Guardar calificación' }).click();
    await doc.getByText('Calificación guardada.', { exact: true }).waitFor();
    assert.equal(typeof notifyChange, 'function');
    notifyChange('adam_grades', 'INSERT', grades.at(-1));
    await plotted.nth(4).waitFor();
    assert.equal(await plotted.count(), 5);
    assert.deepEqual(await chartDates.allTextContents(), [...dates, '13 dic']);
    await plotted.nth(4).hover();
    await tooltip.getByText('0', { exact: true }).waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '70');
    await progressRow.getByText('Peso evaluado 100 %', { exact: true }).waitFor();
    await mathFilter.click();
    await alum.waitForURL(url => !url.searchParams.has('curso') && url.searchParams.getAll('oculto').length === 3);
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
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '70');
    await alum.goto(app + `/notas?curso=${courseId}`);
    const savedRow = alum.getByRole('row', { name: /Caso de planificación/ });
    await savedRow.getByText('0/20', { exact: true }).waitFor();
    await savedRow.getByText('13 dic', { exact: true }).waitFor();
    await alum.locator('.grade-overview').getByText('14/20', { exact: true }).waitFor();
    await alum.locator('.grade-overview').getByText('Meta alcanzada', { exact: true }).waitFor();
    await doc.goto(history);
    const teacherGrade = doc.getByRole('row', { name: /Caso de planificación/ });
    await teacherGrade.getByText('0/20', { exact: true }).waitFor();
    await teacherGrade.getByText('13 dic', { exact: true }).waitFor();
    await doc.getByText('14 / 20', { exact: true }).waitFor();
    await alum.goto(app + `/progreso?curso=${courseId}&serie=promedio`);
    await courseProgress.waitFor();
    await teacherGrade.getByRole('button', { name: /Cambiar nota de/ }).click();
    await doc.getByLabel('Nueva nota (0–20)').fill('20');
    await doc.getByRole('button', { name: 'Guardar nota', exact: true }).click();
    await teacherGrade.getByText('20/20', { exact: true }).waitFor();
    notifyChange('adam_grades', 'UPDATE', grades.at(-1));
    await progressRow.getByText('18/20', { exact: true }).waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '90');
    await plotted.nth(4).hover();
    await tooltip.getByText('18', { exact: true }).waitFor();
    await teacherGrade.getByRole('button', { name: /Quitar nota de/ }).click();
    const removal = doc.getByRole('dialog', { name: 'Quitar calificación' });
    await removal.getByRole('button', { name: 'Cancelar' }).click();
    await teacherGrade.getByText('20/20', { exact: true }).waitFor();
    await teacherGrade.getByRole('button', { name: /Quitar nota de/ }).click();
    await removal.getByRole('button', { name: 'Quitar calificación', exact: true }).click();
    await teacherGrade.getByText('Pendiente', { exact: true }).waitFor();
    notifyChange('adam_courses', 'UPDATE', studentCourses[0]);
    await progressRow.getByText('17.5/20', { exact: true }).waitFor();
    assert.equal(await courseProgress.getAttribute('aria-valuenow'), '87.5');
    assert.deepEqual(await chartDates.allTextContents(), dates);
    await alum.goto(app + `/notas?curso=${courseId}`);
    await savedRow.getByText('Pendiente', { exact: true }).waitFor();
    await doc.goto(app + activities);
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
