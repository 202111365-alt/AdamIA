export default async function checkAdamIA(page) {
  const browser = page.context().browser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const project = 'https://ifsckqkuejbgtrjscugh.supabase.co';
  const base = 'http://127.0.0.1:5193';
  const alerts = [], checks = [];
  const collections = new Map();
  const challenges = new Map();
  const userId = 'cc85c746-6f89-4da0-94bb-410f0f5ce34c';
  const institution = 'qa@urp.edu.pe';
  const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: institution, email_confirmed_at: new Date().toISOString(),
    confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Estudiante QA' }, created_at: new Date().toISOString() };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const jwt = [Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify({ sub: userId, role: 'authenticated', exp })).toString('base64url'), 'test'].join('.');
  const session = { access_token: jwt, refresh_token: 'browser-test-refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
  const uuid = () => crypto.randomUUID();
  let authorizations = 0, otpRequests = 0, qrRedeems = 0;
  let googleEnabled = false, googleReturn = 'cancel', qrAvailable = false, pkceExchanges = 0;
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
    if (path === '/auth/v1/settings') return reply({ external: { google: googleEnabled, email: true } });
    if (path === '/auth/v1/otp') { otpRequests++; return reply({}); }
    if (path === '/auth/v1/verify') {
      const body = unwrap(request);
      if (body.token === '462719' || body.token_hash === 'fixture-qr-token') return reply(session);
      return reply({ code: 'otp_expired', message: 'Invalid code' }, 403);
    }
    if (path === '/auth/v1/user') return reply(user);
    if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
      const input = unwrap(request);
      if (input.auth_code !== 'fixture-google-pkce' || !input.code_verifier) throw new Error('Falta el verificador PKCE');
      pkceExchanges++;
      return reply({ ...session, user: { ...user, app_metadata: { provider: 'google', providers: ['email', 'google'] } } });
    }
    if (path === '/auth/v1/logout') return reply(undefined, 204);
    if (path === '/auth/v1/authorize') {
      authorizations++;
      if (url.searchParams.get('provider') !== 'google' || url.searchParams.get('hd') !== 'urp.edu.pe' ||
          !url.searchParams.get('redirect_to').endsWith('/auth/callback')) throw new Error('Parámetros Google incorrectos');
      const outcome = googleReturn === 'cancel' ? 'error=access_denied' : 'code=fixture-google-pkce';
      return route.fulfill({ status: 302, headers: { ...headers, location: base + '/auth/callback?' + outcome } });
    }
    if (path === '/functions/v1/adam-qr') {
      if (method === 'GET') return reply({ available: qrAvailable });
      const { challenge, deviceProof } = unwrap(request);
      const current = challenges.get(challenge);
      if (current?.device_proof !== deviceProof || !current.approved || current.redeemed) return reply({}, 409);
      current.redeemed = true;
      qrRedeems++;
      return reply({ tokenHash: 'fixture-qr-token' });
    }
    if (!path.startsWith('/rest/v1/')) return reply({}, 404);
    const table = path.replace('/rest/v1/', '');
    if (table.startsWith('rpc/')) {
      const payload = unwrap(request);
      if (table.endsWith('adam_qr_start')) {
        if (payload.challenge) throw new Error('El cliente intentó asignar el identificador de un QR');
        const challenge = uuid();
        challenges.set(challenge, { ...payload, approved: false, redeemed: false });
        return reply({ challenge, expiresAt: new Date(Date.now() + 180_000).toISOString() });
      }
      if (table.endsWith('adam_qr_status')) {
        const c = challenges.get(payload.challenge);
        return reply(c?.device_proof === payload.device_proof ? c.approved ? 'approved' : 'pending' : 'invalid');
      }
      if (table.endsWith('adam_qr_approve')) {
        const c = challenges.get(payload.challenge);
        if (c?.approval_code !== payload.approval_code) return reply(false);
        c.approved = true;
        return reply(true);
      }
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
    if (method === 'GET') return reply(db.filter(matches));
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
      for (const row of db.filter(matches)) Object.assign(row, unwrap(request));
      return reply(undefined, 204);
    }
    if (method === 'DELETE') {
      collections.set(table, db.filter(row => !matches(row)));
      return reply(undefined, 204);
    }
    return reply({}, 405);
  }

  const newPage = async (ctx) => {
    await ctx.route(project + '/**', mock);
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(7500);
    tab.on('pageerror', error => alerts.push(error.message));
    tab.on('console', message => { if (message.type() === 'error') alerts.push(message.text()); });
    return tab;
  };
  const button = (tab, name) => tab.getByRole('button', { name, exact: typeof name === 'string' });
  const heading = (tab, name) => tab.getByRole('heading', { name, level: 1 }).waitFor();
  async function login(tab, path = '/dashboard') {
    await tab.goto(base + path);
    await heading(tab, 'Ingresa a tu espacio académico');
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
    await tab.getByLabel('Correo institucional').fill('qa@urp.edu.pe.example.org');
    await button(tab, 'Enviar código').click();
    await tab.getByRole('alert').getByText('Usa tu correo institucional @urp.edu.pe.').waitFor();
    require(otpRequests === 0, 'El dominio externo llegó a Auth');
    await button(tab, 'Continuar con Google').click();
    await tab.getByRole('alert').getByText(/Google aún no está habilitado/).waitFor();
    require(authorizations === 0, 'Se intentó redirigir a Google con el proveedor desactivado');
    googleEnabled = true;
    await button(tab, 'Continuar con Google').click();
    await heading(tab, 'Acceso sin completar');
    require(authorizations === 1, 'No se inició OAuth');
    await login(tab, '/tareas');
    const welcome = tab.getByRole('dialog', { name: '¿Cómo quieres que te llamemos?' });
    await welcome.getByLabel('Nombre o apodo').fill('Antonio');
    await button(tab, 'Guardar y continuar').click();
    await heading(tab, 'Mis tareas');
    await tab.goto(base + '/dashboard');
    await heading(tab, 'Hola, Antonio.');
    require(await welcome.count() === 0, 'Se repitió la ventana del apodo');
    require(await tab.getByRole('button', {name:'Mapa de cursos'}).count() === 0, 'El panel cargó cursos ficticios');
    checks.push('ruta privada, dominio, inicio Google simulado y sesión OTP');
    await tab.goto(base + '/configuracion');
    await tab.getByRole('heading', {name:'Mi perfil'}).waitFor();
    await tab.getByLabel('Nombre o apodo').fill('Anto Pérez');
    await button(tab, /Guardar cambios/).click();
    await tab.getByText('Cambios guardados', {exact:true}).waitFor();
    await tab.goto(base + '/dashboard');
    await heading(tab, 'Hola, Anto Pérez.');
    require(rows('adam_preferences')[0].name === 'Anto Pérez', 'El apodo editado no se guardó en preferencias');
    checks.push('apodo inicial, persistencia y edición desde Mi perfil');

    await tab.goto(base + '/cuenta');
    await button(tab, 'Cerrar sesión').click();
    await heading(tab, 'Ingresa a tu espacio académico');
    googleReturn = 'confirmed';
    await tab.goto(base + '/acceso?next=%2Fconfiguracion');
    await button(tab, 'Continuar con Google').click();
    await heading(tab, 'Configuración');
    require(pkceExchanges === 1, 'No se completó OAuth PKCE');
    require(await tab.getByLabel('Nombre o apodo').inputValue() === 'Anto Pérez', 'Google perdió el apodo de la cuenta OTP');
    require(rows('adam_preferences').length === 1 && rows('adam_preferences')[0].user_id === userId, 'Se duplicaron las preferencias de la cuenta');
    checks.push('OAuth PKCE y retorno a la misma cuenta institucional ya creada con OTP');

    await tab.goto(base + '/cursos');
    await button(tab, 'Nuevo curso').click();
    await tab.getByLabel('Nombre del curso').fill('Cálculo QA');
    await button(tab, 'Guardar curso').click();
    await tab.getByRole('heading', {name:'Cálculo QA'}).waitFor();
    const courseId = rows('adam_courses')[0].id;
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
    await button(tab, /23:59 · Entrega QA/).waitFor();
    await tab.goto(base + '/recursos');
    await button(tab, 'Agregar recurso').click();
    await tab.getByLabel('Título').fill('Apunte QA');
    await tab.getByRole('dialog').locator('select').last().selectOption('Nota');
    await tab.getByLabel('Contenido').fill('Apuntes de la unidad');
    await button(tab,'Guardar recurso').click();
    await tab.getByText('Apuntes de la unidad',{exact:true}).waitFor();
    checks.push('curso, tarea, calendario, recordatorio y apunte');

    await tab.goto(base + '/notas?curso=' + courseId);
    await heading(tab, 'Calificaciones');
    await button(tab, 'Nueva calificación').click();
    await tab.getByLabel('Evaluación').fill('Parcial QA');
    await tab.getByLabel('Nota sobre 20').fill('16');
    await tab.getByLabel('Peso %').fill('50');
    await button(tab,'Guardar calificación').click();
    await tab.getByText('Parcial QA',{exact:true}).waitFor();
    await tab.getByText('Resultado simulado:',{exact:false}).getByText('15/20',{exact:true}).waitFor();
    await tab.goto(base + '/asistente');
    await tab.getByLabel('Tu pregunta').fill('¿Cómo estudio integrales?');
    await button(tab,'Guardar consulta').click();
    await tab.waitForURL(/chat=/);
    await tab.locator('.conversation-message.user').getByText('¿Cómo estudio integrales?',{exact:true}).waitFor();
    await tab.reload();
    await tab.locator('.conversation-message.user').getByText('¿Cómo estudio integrales?',{exact:true}).waitFor();
    require(rows('adam_messages').length === 1 && rows('adam_messages')[0].role === 'user', 'Se creó una respuesta ficticia');
    checks.push('calificaciones y simulador; historial persistente sin respuestas simuladas');

    const mobile = await newPage(phone);
    await login(mobile);
    await heading(mobile, 'Hola, Anto Pérez.');
    await tab.goto(base + '/cuenta');
    await button(tab, 'Cerrar sesión').click();
    await heading(tab, 'Ingresa a tu espacio académico');
    await button(tab, 'Ingresar con QR').click();
    await tab.getByRole('alert').getByText(/QR aún no está habilitado/).waitFor();
    require(challenges.size === 0, 'Se creó un QR cuando el servidor no estaba disponible');
    qrAvailable = true;
    await button(tab, 'Ingresar con QR').click();
    await tab.getByRole('img', { name: /Código QR/ }).waitFor();
    const [id, challenge] = [...challenges.entries()][0];
    const link = await tab.getByRole('link', { name: 'Abrir confirmación en otra pestaña' }).getAttribute('href');
    const approvalUrl = new URL(link);
    require(approvalUrl.origin === 'https://adamia-browser.example' && approvalUrl.pathname === '/auth/qr'
      && approvalUrl.search === '?id=' + id, 'El QR contiene un origen local o expone la prueba privada');
    await mobile.goto(base + approvalUrl.pathname + approvalUrl.search);
    await heading(mobile, 'Aprobar acceso con QR');
    await mobile.getByLabel('Código que ves en el otro navegador').fill(challenge.approval_code === '000000' ? '999999' : '000000');
    await button(mobile, 'Aprobar este acceso').click();
    await mobile.getByRole('alert').getByText(/código es incorrecto/).waitFor();
    await mobile.getByLabel('Código que ves en el otro navegador').fill(challenge.approval_code);
    await button(mobile, 'Aprobar este acceso').click();
    await mobile.getByRole('status').getByText(/Acceso aprobado/).waitFor();
    await heading(tab, 'Hola, Anto Pérez.');
    require(qrRedeems === 1, 'El navegador canjeó más de una vez');
    require(await welcome.count() === 0, 'El acceso QR volvió a pedir el apodo guardado');
    for (const width of [1440, 768, 390]) {
      await tab.setViewportSize({ width, height: 940 });
      require(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Desborde a ' + width);
    }
    checks.push('QR entre dos contextos, cierre de sesión y layout adaptable');
    return { checks, alerts };
  } catch (error) {
    return { checks, alerts, issue: error.message };
  } finally {
    await context.close();
    await phone.close();
  }
}
