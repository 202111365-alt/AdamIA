export default async function checkAdamIA(page, base = 'http://127.0.0.1:5195') {
  const browser = page.context().browser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const project = process.env.ADAM_TEST_SUPABASE_URL || 'https://ifsckqkuejbgtrjscugh.supabase.co';
  const alerts = [], checks = [];
  const collections = new Map();
  const files = new Map();
  const userId = 'cc85c746-6f89-4da0-94bb-410f0f5ce34c';
  const institution = 'qa@urp.edu.pe';
  const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: institution, email_confirmed_at: new Date().toISOString(),
    confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Estudiante QA' }, created_at: new Date().toISOString() };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const jwt = [Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify({ sub: userId, role: 'authenticated', exp })).toString('base64url'), 'test'].join('.');
  const session = { access_token: jwt, refresh_token: 'browser-test-refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
  const uuid = () => crypto.randomUUID();
  let otpRequests = 0;
  let invalidOtp = false;
  let savedPassword = '';
  let chatUnavailable = true;
  let chatReads = 0;
  const stamp = () => new Date().toISOString();
  const rows = name => { if (!collections.has(name)) collections.set(name, []); return collections.get(name); };
  const unwrap = request => request.postData() ? request.postDataJSON() : {};
  const require = (condition, label) => { if (!condition) throw new Error(label); };

  async function mock(route) {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const headers = {
      'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': '*', 'content-type': 'application/json',
    };
    const reply = (json, status = 200) => route.fulfill({ status, headers, body: json === undefined ? '' : JSON.stringify(json) });
    if (method === 'OPTIONS') return reply(undefined, 204);
    if (path === '/auth/v1/otp') { otpRequests++; return reply({}); }
    if (path === '/auth/v1/verify') {
      const body = unwrap(request);
      if (body.token === '462719') return reply(session);
      invalidOtp = true;
      return reply({ code: 'otp_expired', message: 'Invalid code' }, 403);
    }
    if (path === '/auth/v1/user') {
      if (method === 'PUT') savedPassword = unwrap(request).password;
      return reply({ user });
    }
    if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
      const { email, password } = unwrap(request);
      return email === institution && password === savedPassword ? reply(session) : reply({}, 400);
    }
    if (path === '/auth/v1/logout') return reply(undefined, 204);
    if (path === '/functions/v1/adam-chat') return reply({ available: false });
    const bucketPath = '/storage/v1/object/adam-study-resources';
    const signPath = '/storage/v1/object/sign/adam-study-resources/';
    if (method === 'POST' && path.startsWith(`${bucketPath}/`)) {
      const key = path.slice(bucketPath.length + 1);
      files.set(key, request.postDataBuffer());
      return reply({ Key: key });
    }
    if (method === 'DELETE' && path === bucketPath) {
      const { prefixes } = unwrap(request);
      return reply(prefixes.filter(key => files.delete(key)).map(name => ({ name })));
    }
    if (path.startsWith(signPath)) {
      const key = path.slice(signPath.length);
      if (!files.has(key)) return reply({ message: 'Archivo de prueba ausente' }, 404);
      if (method === 'POST') return reply({ signedURL: `/object/sign/adam-study-resources/${key}?token=fixture` });
      return route.fulfill({ headers: { 'content-disposition': 'attachment; filename="guia.pdf"' }, body: '%PDF-1.7' });
    }
    if (path === '/rest/v1/rpc/adam_assistant_calendar_ids') return reply([]);
    if (!path.startsWith('/rest/v1/')) return reply({}, 404);
    const table = path.replace('/rest/v1/', '');
    if (method === 'GET' && ['adam_messages', 'adam_threads'].includes(table)) {
      chatReads++;
      if (chatUnavailable) return reply({ message: 'Fixture: chat unavailable' }, 503);
    }
    if (table.startsWith('rpc/')) {
      const payload = unwrap(request);
      if (table.endsWith('adam_add_message')) {
        const threadId = payload.requested_thread || uuid();
        const messageId = uuid();
        if (!payload.requested_thread) rows('adam_threads').push({ id: threadId, title: payload.message_text.slice(0, 100), user_id: userId, created_at: stamp() });
        rows('adam_messages').push({ id: messageId, thread_id: threadId, user_id: userId, role: 'user', content: payload.message_text, created_at: stamp() });
        return reply({ threadId, messageId });
      }
    }
    const db = rows(table);
    const conditions = [...url.searchParams.entries()].filter(([, value]) => value.startsWith('eq.'));
    const matches = row => conditions.every(([key, value]) => String(row[key]) === value.slice(3));
    if (method === 'GET') {
      const offset = Number(url.searchParams.get('offset') || 0);
      const limit = Number(url.searchParams.get('limit') || db.length);
      return reply(db.filter(matches).slice(offset, offset + limit));
    }
    if (method === 'POST') {
      const input = unwrap(request);
      const key = table === 'adam_preferences' ? ['user_id'] : table === 'adam_reminders' ? ['user_id', 'task_id'] : ['id'];
      const record = { id: uuid(), created_at: stamp(), user_id: userId, ...input };
      const existing = db.find(item => key.every(k => item[k] === record[k]));
      if (existing) Object.assign(existing, input);
      else db.push(table === 'adam_preferences' ? { name: '', semester: '', accent: null, sidebar_pinned: false, notifications: true, theme: 'dark', passing_grade: 11, ...record } : record);
      if (table === 'adam_tasks') {
        const linked = rows('adam_events').find(item => item.task_id === record.id);
        const event = { id: linked?.id || uuid(), user_id: userId, task_id: record.id, course_id: record.course_id, title: record.title, date: record.due, time: '23:59:00', type: 'Tarea' };
        if (linked) Object.assign(linked, event);
        else rows('adam_events').push(event);
      }
      return reply(undefined, 204);
    }
    if (method === 'PATCH') {
      const edited = db.filter(matches);
      for (const row of edited) Object.assign(row, unwrap(request));
      return url.searchParams.has('select') ? reply(edited) : reply(undefined, 204);
    }
    if (method === 'DELETE') {
      const deleted = db.filter(matches);
      collections.set(table, db.filter(row => !matches(row)));
      if (table === 'adam_tasks') {
        const ids = new Set(deleted.map(task => task.id));
        for (const related of ['adam_events', 'adam_reminders']) collections.set(related, rows(related).filter(row => !ids.has(row.task_id)));
      }
      return url.searchParams.has('select') ? reply(deleted) : reply(undefined, 204);
    }
    return reply({}, 405);
  }

  const newPage = async (ctx) => {
    await ctx.route(project + '/**', mock);
    await ctx.routeWebSocket(project.replace(/^https:/, 'wss:') + '/**', () => {});
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(7500);
    tab.on('pageerror', error => alerts.push(error.message));
    tab.on('console', message => {
      const expectedOtpError = invalidOtp && message.location().url.endsWith('/auth/v1/verify') && message.text().includes('403');
      if (message.type() === 'error' && !expectedOtpError) alerts.push(message.text());
    });
    return tab;
  };
  const button = (tab, name) => tab.getByRole('button', { name, exact: typeof name === 'string' });
  const heading = (tab, name) => tab.getByRole('heading', { name, level: 1 }).waitFor();
  async function login(tab, path = '/dashboard') {
    await tab.goto(base + path);
    await heading(tab, 'Ingresa a tu espacio académico');
    await button(tab, 'Ingresar con un código por correo').click();
    await tab.getByLabel('Correo institucional').fill(institution);
    await button(tab, 'Enviar código').click();
    await tab.getByLabel('Código de acceso').fill('462719');
    await button(tab, 'Verificar código').click();
  }

  try {
    const tab = await newPage(context);
    await tab.goto(base + '/tareas');
    await heading(tab, 'Ingresa a tu espacio académico');
    require(tab.url().includes('next=%2Ftareas'), 'No se preservó la ruta privada');
    await button(tab, 'Ingresar con un código por correo').click();
    await tab.getByLabel('Correo institucional').fill('qa@urp.edu.pe.example.org');
    await button(tab, 'Enviar código').click();
    await tab.getByRole('alert').getByText('Usa tu correo institucional @urp.edu.pe.').waitFor();
    require(otpRequests === 0, 'El dominio externo llegó a Auth');
    require(!(await button(tab, 'Continuar con Google').count()), 'El login todavía muestra Google');
    await tab.getByLabel('Correo institucional').fill(institution);
    await button(tab, 'Enviar código').click();
    await tab.getByLabel('Código de acceso').fill('999999');
    await button(tab, 'Verificar código').click();
    await tab.getByRole('alert').waitFor();
    require(invalidOtp, 'No se gestionó el código rechazado');
    await button(tab, 'Reenviar código').click();
    await tab.getByRole('alert').getByText('Espera un minuto antes de pedir otro código.').waitFor();
    await button(tab, 'Cambiar correo').click();
    await tab.getByLabel('Correo institucional').waitFor();
    await login(tab, '/tareas');
    const welcome = tab.getByRole('dialog', { name: '¿Cómo quieres que te llamemos?' });
    const nickname = welcome.getByLabel('Nombre o apodo');
    const accept = button(welcome, 'Aceptar');
    await accept.waitFor();
    require(await accept.isDisabled(), 'Se puede aceptar un apodo vacío');
    require(await welcome.getByRole('button').count() === 1 && await welcome.getByRole('link').count() === 0,
      'La bienvenida tiene más de una acción');
    for (const [width, height] of [[1440, 980], [768, 1024], [390, 844]]) {
      await tab.setViewportSize({ width, height });
      const fillsForm = await accept.evaluate(button =>
        Math.abs(button.getBoundingClientRect().width - button.form.getBoundingClientRect().width) < 1);
      require(fillsForm,
        'Aceptar no ocupa todo el ancho disponible a ' + width);
    }
    await tab.setViewportSize({ width: 1440, height: 980 });
    await nickname.fill('  Antonio  ');
    await accept.click();
    await tab.waitForURL(base + '/dashboard');
    await welcome.waitFor({ state: 'hidden' });
    require(rows('adam_preferences')[0]?.name === 'Antonio', 'El apodo inicial no se guardó en preferencias');
    await heading(tab, 'Hola, Antonio.');
    await tab.reload();
    await heading(tab, 'Hola, Antonio.');
    require(chatReads === 0, 'Abrir Inicio consultó el historial del asistente');
    chatUnavailable = false;
    require(await welcome.count() === 0, 'Se repitió la ventana del apodo');
    require(await tab.getByRole('button', {name:'Mapa de cursos'}).count() === 0, 'El panel cargó cursos ficticios');
    checks.push('ruta privada, dominio institucional y acceso por código enviado por correo');
    await tab.goto(base + '/configuracion');
    await tab.getByRole('heading', {name:'Mi perfil'}).waitFor();
    await tab.getByLabel('Nombre o apodo').fill('Anto Pérez');
    await tab.getByLabel('Período académico').fill('2026-II');
    await tab.getByLabel('Tema',{exact:true}).selectOption('light');
    await tab.getByLabel('Mostrar avisos académicos').uncheck();
    await button(tab, /Guardar cambios/).click();
    await tab.getByText('Cambios guardados', {exact:true}).waitFor();
    await tab.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await button(tab,'Ver avisos académicos').click();
    await tab.getByText('Los avisos están desactivados en tu perfil.',{exact:true}).waitFor();
    await tab.getByRole('dialog').getByRole('link',{name:'Preferencias'}).click();
    await tab.getByLabel('Mostrar avisos académicos').check();
    await button(tab,/Guardar cambios/).click();
    await tab.getByText('Cambios guardados',{exact:true}).waitFor();
    await button(tab,'Cambiar a tema oscuro').click();
    await tab.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await tab.getByLabel('Color de acento').fill('#285f98');
    await button(tab,'Aplicar color').click();
    await tab.waitForFunction(() => document.documentElement.dataset.customAccent === 'true');
    await button(tab,'Restablecer color').click();
    await tab.waitForFunction(() => !document.documentElement.dataset.customAccent);
    await button(tab,'Fijar barra lateral').click();
    await tab.locator('.app[data-rail-pinned="true"]').waitFor();
    await button(tab,'Fijar barra lateral').click();
    await tab.locator('.app[data-rail-pinned="false"]').waitFor();
    await tab.goto(base + '/dashboard');
    await heading(tab, 'Hola, Anto Pérez.');
    require(rows('adam_preferences')[0].name === 'Anto Pérez', 'El apodo editado no se guardó en preferencias');
    checks.push('apodo inicial, persistencia y edición desde Mi perfil');

    const courseId = uuid();
    rows('adam_courses').push({ id: courseId, user_id: userId, name: 'Cálculo QA', teacher: 'Docente QA',
      favorite: false, color: '#778c46', units: [], passing_grade: null, assignment_active: true, created_at: stamp() });
    await tab.goto(base + '/cursos');
    await tab.getByRole('heading', {name:'Cálculo QA'}).waitFor();
    require(!(await button(tab, 'Nuevo curso').count()), 'El alumno todavía puede crear cursos');
    await tab.getByRole('link', {name:/Cálculo QA/}).click();
    await button(tab, 'Favorito').click();
    await tab.getByRole('button', { name: 'Favorito', pressed: true }).waitFor();
    require(!(await button(tab, 'Editar curso').count()), 'El alumno todavía puede editar cursos');
    await tab.goto(base + '/cursos');
    await button(tab, 'Completados').click();
    await tab.getByText('No hay cursos que coincidan con tu búsqueda.').waitFor();
    await button(tab, 'En curso').click();
    await tab.getByRole('heading', { name: 'Cálculo QA' }).waitFor();
    await button(tab, 'Favoritos').click();
    await button(tab, 'Cambiar a vista de lista').click();
    await tab.getByLabel('Buscar cursos').fill('calculo');
    await tab.getByRole('link', {name:/Cálculo QA/}).click();
    await tab.getByText('Docente QA · 2026-II',{exact:true}).waitFor();
    await tab.goto(base + '/tareas');
    await button(tab, 'Nueva tarea').click();
    await tab.getByLabel('Título').fill('Entrega QA');
    await button(tab, 'Guardar tarea').click();
    await button(tab, 'Editar: Entrega QA').click();
    await button(tab, 'Recordatorio').click();
    await button(tab, 'Guardar recordatorio').click();
    await tab.getByRole('dialog', {name:'Editar tarea'}).waitFor();
    await button(tab, 'Cerrar').click();
    await tab.goto(base + '/calendario');
    await button(tab, /23:59 · Entrega QA/).click();
    await tab.getByRole('link',{name:'Ver tarea',exact:true}).click();
    await tab.waitForURL(/tarea=/);
    await button(tab, 'Completar: Entrega QA').click();
    await button(tab, 'Reabrir: Entrega QA').click();
    await button(tab, 'Completar: Entrega QA').waitFor();
    await tab.getByRole('link', { name: 'Ver todas las tareas', exact: true }).click();
    await tab.getByLabel('Estado', { exact: true }).selectOption('Completada');
    await tab.getByText('No hay tareas que coincidan con estos filtros.').waitFor();
    await tab.getByLabel('Estado', { exact: true }).selectOption('Todas');
    await tab.getByLabel('Buscar tareas').fill('Entrega QA');
    await button(tab, 'Completar: Entrega QA').waitFor();
    await tab.goto(base + '/calendario');
    await button(tab, 'Semana').click();
    await button(tab, 'Día').click();
    await button(tab, 'Período siguiente').click();
    await button(tab, 'Período anterior').click();
    await button(tab, 'Hoy').click();
    await button(tab, 'Agregar evento').click();
    await tab.getByLabel('Título').fill('Examen QA');
    await button(tab, 'Guardar evento').click();
    await button(tab, /Examen QA/).click();
    await tab.getByLabel('Título').fill('Examen QA editado');
    await button(tab, 'Guardar evento').click();
    await button(tab, /Examen QA editado/).click();
    await button(tab, 'Eliminar evento').click();
    await tab.getByRole('dialog',{name:'Eliminar evento'}).getByRole('button',{name:'Eliminar evento'}).click();
    await button(tab, /Entrega QA/).waitFor();
    await tab.goto(base + '/recursos');
    await button(tab, 'Agregar recurso').click();
    const typeSelect = tab.getByRole('dialog').locator('select').nth(1);
    await typeSelect.waitFor();
    require((await typeSelect.locator('option').allTextContents()).join(',') === 'PDF,Word,PowerPoint,Excel,Video,Enlace', 'Tipos de recursos incorrectos');
    await tab.getByLabel('Título').fill('Guía QA');
    await typeSelect.selectOption('PDF');
    await tab.getByLabel('Archivo', { exact: true }).setInputFiles({ name: 'guia.txt', mimeType: 'text/plain', buffer: Buffer.from('Archivo inválido') });
    await tab.getByText('Elige un archivo de tipo PDF.', { exact: true }).waitFor();
    require(await button(tab, 'Guardar recurso').isDisabled(), 'El formulario permite un archivo de tipo incorrecto');
    await tab.getByLabel('Archivo', { exact: true }).setInputFiles({ name: 'guia.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
    await button(tab,'Guardar recurso').click();
    await tab.getByRole('heading', { name: 'Guía QA' }).waitFor();
    require(files.size === 1, 'El archivo no se guardó en Storage');
    await tab.reload();
    await tab.getByText('guia.pdf', { exact: true }).waitFor();
    await button(tab, 'PDF').click();
    const download = tab.waitForEvent('download');
    await button(tab, 'Descargar archivo').click();
    require((await download).suggestedFilename() === 'guia.pdf', 'El recurso no se descargó con su nombre original');
    await button(tab, 'Editar recurso: Guía QA').click();
    await tab.getByLabel('Título').fill('Guía actualizada QA');
    await button(tab, 'Guardar recurso').click();
    await tab.getByRole('heading', { name: 'Guía actualizada QA' }).waitFor();
    require(files.size === 1, 'Editar el título duplicó el archivo');
    await button(tab, 'Eliminar recurso: Guía actualizada QA').click();
    await tab.getByRole('dialog', { name: 'Eliminar recurso' }).getByRole('button', { name: 'Eliminar recurso' }).click();
    await tab.getByRole('heading', { name: 'Guía actualizada QA' }).waitFor({ state: 'hidden' });
    require(files.size === 0, 'Se eliminó el recurso pero quedó su archivo');
    await button(tab, 'Video').click();
    await button(tab, 'Agregar recurso').click();
    await tab.getByLabel('Título').fill('Video QA');
    await typeSelect.selectOption('Video');
    await tab.getByLabel('Guardar como').selectOption('enlace');
    await tab.getByLabel('URL del recurso').fill('https://example.com/video');
    await button(tab, 'Guardar recurso').click();
    await tab.getByRole('heading', { name: 'Video QA' }).waitFor();
    require((await tab.getByRole('link', { name: 'Abrir recurso' }).getAttribute('href')) === 'https://example.com/video', 'El enlace de video no quedó guardado');
    await tab.goto(base + '/dashboard');
    await button(tab, 'Mapa de cursos').click();
    const mapDialog = tab.getByRole('dialog', { name: 'Mapa de cursos' });
    const sceneRequests = [];
    const rememberSceneRequest = request => {
      if (/\/(?:course-scene|three-core|three-renderer)-/.test(request.url())) sceneRequests.push(request.url());
    };
    tab.on('request', rememberSceneRequest);
    await mapDialog.getByText('Vista 2D', { exact: true }).waitFor();
    await button(tab, 'Activar 3D').click();
    const canvas = mapDialog.locator('canvas');
    const unavailable = mapDialog.getByText(/La vista 3D no está disponible en este dispositivo/);
    await canvas.or(unavailable).waitFor();
    if (await canvas.isVisible()) {
      require(sceneRequests.some(url => url.includes('course-scene-')), 'El mapa no cargó su escena de forma diferida');
      await button(tab, 'Girar a la derecha').click();
      await button(tab, 'Volver a 2D').click();
      await mapDialog.getByText('Vista 2D', { exact: true }).waitFor();
      checks.push('mapa 3D cargado bajo demanda, rotación y regreso a 2D');
    } else checks.push('mapa 2D disponible al faltar WebGL');
    tab.off('request', rememberSceneRequest);
    await tab.getByRole('group',{name:'Cursos del mapa'}).getByRole('button',{name:/Cálculo QA/}).click();
    await tab.getByRole('link',{name:'Abrir curso'}).click();
    await heading(tab,'Cálculo QA');
    await tab.keyboard.press('Control+k');
    const search = tab.getByRole('combobox',{name:'Buscar cursos, tareas y recursos'});
    await search.fill('Entrega QA');
    await search.press('ArrowDown');
    await search.press('ArrowUp');
    await search.press('Enter');
    await heading(tab,'Mis tareas');
    await button(tab,'Ver avisos académicos').click();
    await tab.getByRole('dialog',{name:'Avisos académicos'}).getByRole('link',{name:/Entrega QA/}).click();
    await tab.waitForURL(/tarea=/);
    checks.push('curso, tarea, calendario, recordatorio y recursos de estudio');

    rows('adam_grades').push({ id: courseId, course_id: courseId, user_id: userId,
      title: 'Nota actual del docente', score: 16, weight: 100, assessed_on: '2026-12-05' });
    await tab.goto(base + '/notas?curso=' + courseId);
    await heading(tab, 'Calificaciones');
    await tab.getByRole('row', { name: /Nota actual del docente/ }).waitFor();
    require(!(await button(tab, 'Nueva calificación').count()), 'El alumno todavía puede registrar notas');
    require(!(await tab.getByText('Simulador de aprobación', { exact: true }).count()), 'El simulador todavía está en Calificaciones');
    await tab.getByRole('row', { name: /Nota actual del docente/ }).getByText('16/20', { exact: true }).waitFor();
    await tab.goto(base + '/cuenta');
    await tab.getByLabel('Nueva contraseña').fill('Clave-de-fixture-58');
    await tab.getByLabel('Repite la contraseña').fill('Clave-de-fixture-58');
    await button(tab, 'Guardar contraseña').click();
    await tab.getByText(/Contraseña guardada/).waitFor();
    await button(tab, 'Cerrar sesión').click();
    await tab.getByLabel('Correo institucional').fill(institution);
    await tab.getByLabel('Contraseña', { exact: true }).fill('Clave-de-fixture-58');
    await button(tab, 'Iniciar sesión').click();
    await heading(tab, 'Hola, Anto Pérez.');
    await tab.goto(base + '/asistente');
    await tab.getByLabel('Tu pregunta').fill('¿Cómo estudio integrales?');
    await button(tab,'Guardar consulta').click();
    await tab.waitForURL(/chat=/);
    await tab.locator('.conversation-message.user').getByText('¿Cómo estudio integrales?',{exact:true}).waitFor();
    await tab.reload();
    await tab.locator('.conversation-message.user').getByText('¿Cómo estudio integrales?',{exact:true}).waitFor();
    require(rows('adam_messages').length === 1 && rows('adam_messages')[0].role === 'user', 'Se creó una respuesta ficticia');
    checks.push('calificaciones oficiales de solo lectura y conversación persistente');

    const mobile = await newPage(phone);
    await login(mobile);
    await heading(mobile, 'Hola, Anto Pérez.');
    const sessionPrompt = '¿Deseas cerrar sesión?';
    const isBelowAvatar = panel => panel.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      const avatar = element.previousElementSibling.getBoundingClientRect();
      return bounds.top > avatar.bottom && bounds.top - avatar.bottom < 16
        && Math.abs(bounds.right - avatar.right) < 1 && bounds.left >= 0;
    });
    await button(mobile, 'Opciones de sesión').tap();
    const mobileSession = mobile.getByRole('dialog', { name: sessionPrompt });
    require(await isBelowAvatar(mobileSession), 'El desplegable móvil no está anclado al avatar');
    await button(mobileSession, 'Cancelar').tap();
    await mobileSession.waitFor({ state: 'hidden' });
    await heading(mobile, 'Hola, Anto Pérez.');

    await tab.goto(base + '/configuracion');
    await heading(tab, 'Configuración');
    const avatar = button(tab, 'Opciones de sesión');
    const session = tab.getByRole('dialog', { name: sessionPrompt });
    require(await tab.getByRole('link', { name: 'Gestionar sesión' }).count() === 0 && await session.count() === 0,
      'La sesión tiene una acción visible fuera del avatar');
    await avatar.press('Enter');
    await session.waitFor();
    require(await isBelowAvatar(session), 'El desplegable no está debajo del avatar');
    await tab.keyboard.press('Escape');
    await session.waitFor({ state: 'hidden' });
    require(await avatar.evaluate(element => document.activeElement === element), 'El avatar no recuperó el foco');
    await avatar.click();
    await tab.getByRole('heading', { name: 'Configuración', level: 1 }).click();
    await session.waitFor({ state: 'hidden' });
    await avatar.click();
    await button(session, 'Cerrar sesión').click();
    await tab.waitForURL(url => url.pathname === '/acceso');
    await heading(tab, 'Ingresa a tu espacio académico');
    checks.push('desplegable anclado al avatar, cancelación táctil, clic fuera, foco por teclado y cierre confirmado');
    require(await button(tab, 'Ingresar con QR').count() === 0, 'Aparece el acceso retirado');
    await tab.goto(base + '/auth/qr?id=' + uuid());
    await tab.waitForURL(url => url.pathname === '/acceso' && !url.search);
    await heading(tab, 'Ingresa a tu espacio académico');
    await login(tab);
    await heading(tab, 'Hola, Anto Pérez.');
    require(await welcome.count() === 0, 'El acceso por correo volvió a pedir el apodo guardado');
    checks.push('enlaces antiguos de QR redirigen al acceso por correo y el apodo se conserva');

    const routes = [
      ['/dashboard','Hola, Anto Pérez.'], ['/cursos','Mis cursos'], ['/cursos/' + courseId,'Cálculo QA'],
      ['/tareas','Mis tareas'], ['/notas','Calificaciones'], ['/calendario','Calendario académico'],
      ['/recursos','Recursos de estudio'], ['/progreso','Mi progreso'], ['/asistente','Asistente ADAM IA'], ['/configuracion','Configuración'],
    ];
    for (const [width, height] of [[1440,900], [768,1024], [390,844], [320,700]]) {
      await tab.setViewportSize({ width, height });
      for (const [path, title] of routes) {
        await tab.goto(base + path);
        await heading(tab, title);
        require(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Desborde en ' + path + ' a ' + width);
      }
    }
    await button(tab, 'Abrir navegación').click();
    await tab.getByRole('navigation', {name:'Principal móvil'}).getByRole('link', {name:'Mi progreso'}).click();
    await heading(tab, 'Mi progreso');
    await button(tab, 'Registrar estudio').click();
    await tab.getByLabel('Minutos',{exact:true}).fill('25');
    await button(tab, 'Guardar sesión').click();
    await tab.getByText('25 min',{exact:true}).waitFor();
    await button(tab, /Editar sesión .*25 minutos/).click();
    await tab.getByLabel('Minutos',{exact:true}).fill('35');
    await button(tab, 'Guardar sesión').click();
    await tab.getByText('35 min',{exact:true}).waitFor();
    await button(tab, /Eliminar sesión .*35 minutos/).click();
    await button(tab, 'Eliminar sesión').click();
    await tab.getByText('Aún no hay sesiones registradas.',{exact:true}).waitFor();
    await tab.goto(base + '/recursos');
    await button(tab,'PDF').click();
    await tab.getByText('No se encontraron recursos.',{exact:true}).waitFor();
    await button(tab,'Video').click();
    await tab.getByLabel('Buscar recursos').fill('Video QA');
    await button(tab,'Editar recurso: Video QA').click();
    await tab.getByLabel('Título').fill('Video QA editado');
    await button(tab,'Guardar recurso').click();
    await tab.getByRole('heading', { name: 'Video QA editado', exact: true }).waitFor();
    await button(tab,'Eliminar recurso: Video QA editado').click();
    await tab.getByRole('dialog',{name:'Eliminar recurso'}).getByRole('button',{name:'Eliminar recurso'}).click();
    await tab.getByText('No se encontraron recursos.',{exact:true}).waitFor();
    await tab.goto(base + '/tareas');
    await button(tab, 'Editar: Entrega QA').click();
    await tab.getByLabel('Título').fill('Entrega QA editada');
    await button(tab, 'Guardar tarea').click();
    const editedTask = rows('adam_tasks').find(task => task.title === 'Entrega QA editada');
    require(editedTask, 'La edición de la tarea no se guardó');
    await button(tab, 'Eliminar: Entrega QA editada').click();
    await tab.getByRole('dialog', { name: 'Eliminar tarea' }).getByRole('button', { name: 'Eliminar tarea' }).click();
    await tab.getByText('No hay tareas que coincidan con estos filtros.').waitFor();
    require(!rows('adam_tasks').some(task => task.id === editedTask.id)
      && !rows('adam_events').some(event => event.task_id === editedTask.id), 'Quedó la tarea o su evento tras eliminarla');
    await tab.goto(base + '/asistente?chat=' + rows('adam_threads')[0].id);
    await button(tab,'Eliminar conversación').click();
    await tab.getByRole('dialog',{name:'Eliminar conversación'}).getByRole('button',{name:'Eliminar conversación'}).click();
    await tab.getByText('¿Qué quieres estudiar?',{exact:true}).waitFor();
    await tab.goto(base + '/cursos/' + courseId);
    await heading(tab, 'Cálculo QA');
    require(!(await button(tab, 'Eliminar curso').count()), 'El alumno todavía puede eliminar cursos');
    checks.push('menú móvil, registro y edición de estudio y confirmaciones de eliminación');
    await tab.goto(base + '/configuracion');
    await tab.getByText('Cómo instalar en el celular', { exact: true }).click();
    await tab.getByText('iPhone o iPad:', { exact: true }).waitFor();
    await tab.evaluate(() => {
      const event = new Event('beforeinstallprompt', { cancelable: true });
      Object.defineProperties(event, {
        prompt: { value: async () => {} },
        userChoice: { value: Promise.resolve({ outcome: 'accepted' }) },
      });
      window.dispatchEvent(event);
    });
    await button(tab, 'Instalar aplicación').click();
    await tab.getByRole('status').getByText('AdamIA ya está instalada en este dispositivo.').waitFor();
    await tab.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
    const assets = await tab.evaluate(async () => {
      const names = await caches.keys();
      const keys = await Promise.all(names.filter(name => name.startsWith('adamia-offline-')).map(async name => (await (await caches.open(name)).keys()).map(req => new URL(req.url).pathname)));
      return keys.flat();
    });
    require(assets.length === 1 && assets[0] === '/offline.html', 'La PWA almacenó una respuesta distinta del aviso público');
    await context.setOffline(true);
    await tab.goto(base + '/tareas');
    await heading(tab, 'AdamIA está sin conexión');
    await context.setOffline(false);
    checks.push('10 rutas en cuatro tamaños, guía iOS, flujo de instalación y aviso sin conexión');
    return { checks, alerts };
  } catch (error) {
    return { checks, alerts, issue: error.message };
  } finally {
    await context.close();
    await phone.close();
  }
}
