export default async function checkAssistant(page, app = 'http://127.0.0.1:5196') {
  const db = 'https://ifsckqkuejbgtrjscugh.supabase.co';
  const browser = page.context().browser();
  const device = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const tab = await device.newPage();
  tab.setDefaultTimeout(8000);
  const user = { id: crypto.randomUUID(), aud: 'authenticated', role: 'authenticated', email: 'qa@urp.edu.pe',
    email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: {} };
  const expire = Math.floor(Date.now() / 1000) + 3600;
  const jwt = [Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
    Buffer.from(JSON.stringify({ sub: user.id, exp: expire })).toString('base64url'), 'qa'].join('.');
  const session = { access_token: jwt, refresh_token: 'fixture', token_type: 'bearer', expires_at: expire, expires_in: 3600, user };
  const threadId = crypto.randomUUID();
  const courseId = crypto.randomUUID();
  let studyMemory = '';
  const drafts = [], messages = [], submissions = [], decisions = [];
  const b = (name) => tab.getByRole('button', { name, exact: true });
  const check = (pass, message) => { if (!pass) throw new Error(message); };
  const errors = [];
  tab.on('pageerror', error => errors.push(error.message));
  tab.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await device.route(db + '/**', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const reply = (data, status = 200) => route.fulfill({ status,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS', 'content-type': 'application/json' },
      body: data === undefined ? '' : JSON.stringify(data),
    });
    if (req.method() === 'OPTIONS') return reply(undefined, 204);
    if (path.endsWith('/otp')) return reply({});
    if (path.endsWith('/verify')) return reply(session);
    if (path.endsWith('/user')) return reply(user);
    if (path.endsWith('/adam_preferences')) return reply([{ name: 'Estudiante QA', user_id: user.id, semester: '', theme: 'dark', notifications: true, sidebar_pinned: false, passing_grade: 11, accent: null }]);
    if (path.endsWith('/adam_courses')) return reply([{ id: courseId, user_id: user.id, name: 'Cálculo', units: [] }]);
    if (path.endsWith('/adam_study_memory')) {
      if (req.method() === 'POST') {
        const row = req.postDataJSON();
        if (row.user_id !== user.id) return reply({}, 403);
        studyMemory = row.study_context;
        return reply(undefined, 201);
      }
      if (new URL(req.url()).searchParams.get('user_id') !== `eq.${user.id}`) return reply({}, 403);
      if (req.method() === 'DELETE') { studyMemory = ''; return reply(undefined, 204); }
      return reply(studyMemory ? [{ study_context: studyMemory }] : []);
    }
    if (path.endsWith('/adam-chat')) {
      if (req.method() === 'GET') return reply({ available: true, privateInput: true, studyMemory: true, images: true, pdf: true });
      submissions.push(req.postDataJSON());
      const id = crypto.randomUUID();
      messages.push({ id, thread_id: threadId, role: 'assistant', content: submissions.length === 1 ? 'Respuesta de prueba de interfaz.' : 'Revisa esta propuesta.', created_at: new Date().toISOString() });
      if (submissions.length === 2) drafts.push({ id: crypto.randomUUID(), message_id: id, thread_id: threadId, kind: 'task.create',
        status: 'pending', payload: { title: 'Ejercicio temporal', priority: 'Media', due: '2030-01-18', courseId: null } });
      return reply({ saved: true });
    }
    if (path.endsWith('/adam_add_message')) {
      const id = crypto.randomUUID();
      messages.push({ id, thread_id: threadId, role: 'user', content: req.postDataJSON().message_text, created_at: new Date().toISOString() });
      return reply({ threadId, messageId: id });
    }
    if (path.endsWith('/adam_confirm_chat_change')) {
      const request = req.postDataJSON();
      decisions.push(request);
      const draft = drafts.find(item => item.id === request.proposal_id);
      draft.status = request.approve ? 'applied' : 'declined';
      return reply(draft.status);
    }
    if (path.endsWith('/adam_threads')) return reply(messages.length ? [{ id: threadId, title: 'QA', created_at: new Date().toISOString() }] : []);
    if (path.endsWith('/adam_messages')) return reply(messages);
    if (path.endsWith('/adam_chat_proposals')) return reply(drafts);
    return reply([]);
  });

  try {
    await tab.goto(app + `/asistente?curso=${courseId}`);
    await tab.getByLabel('Correo institucional').fill(user.email);
    await b('Enviar código').click();
    await tab.getByLabel('Código de acceso').fill('654321');
    await b('Verificar código').click();
    await tab.getByText('IA habilitada', { exact: true }).waitFor();
    const academic = tab.getByLabel('Incluir notas, tareas y exámenes de Cálculo');
    const memory = tab.getByLabel('Incluir mensajes de otros chats y análisis privados anteriores');
    const savedMemory = tab.getByLabel('Usar mi memoria de estudio guardada');
    const note = tab.getByLabel('Mi nota de estudio');
    const noteText = 'Prefiero estudiar con ejemplos en sesiones de 30 minutos.';
    await tab.getByText('Memoria de estudio', { exact: true }).click();
    await note.fill(noteText);
    await b('Guardar memoria').click();
    await tab.getByText('Memoria guardada.', { exact: true }).waitFor();
    await tab.reload();
    await savedMemory.waitFor();
    await tab.getByText('Memoria de estudio', { exact: true }).click();
    check(await note.inputValue() === noteText, 'La memoria guardada no reapareció al recargar');
    check(!await academic.isChecked() && !await memory.isChecked() && !await savedMemory.isChecked(), 'El consentimiento estaba marcado por defecto');
    await tab.getByLabel('Tu pregunta').fill('Explica este tema.');
    await b('Enviar consulta').click();
    await tab.getByText('Respuesta de prueba de interfaz.', { exact: true }).waitFor();
    check(submissions[0].shareAcademic === false && submissions[0].shareMemory === false && submissions[0].shareStudyMemory === false && !submissions[0].attachment, 'Se envió contexto sin autorización');
    await academic.check();
    await memory.check();
    await savedMemory.check();
    await tab.getByLabel('Permitir propuestas de cambio para revisar').check();
    await tab.getByLabel('Adjuntar archivo de hasta 3 MB').setInputFiles({ name: 'ejercicio.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') });
    await tab.getByLabel('Tu pregunta').fill('Propón una tarea para resolver el ejercicio.');
    await b('Enviar consulta').click();
    await b('Revisar y confirmar').click();
    check(submissions[1].shareAcademic && submissions[1].courseId === courseId && submissions[1].shareMemory && submissions[1].shareStudyMemory && submissions[1].allowProposals && submissions[1].attachment.mimeType === 'application/pdf', 'La solicitud no incluyó lo seleccionado');
    check(!JSON.stringify(submissions[1]).includes(noteText), 'El cliente envió el texto de memoria en lugar del permiso');
    check(!await savedMemory.isChecked(), 'El permiso de memoria persistió tras responder');
    check(decisions.length === 0, 'El asistente escribió antes de la confirmación');
    await b('Cancelar').click();
    check(decisions.length === 0, 'Cancelar envió una operación');
    await b('Revisar y confirmar').click();
    await b('Aplicar cambio').click();
    await tab.getByText('Cambio aplicado.', { exact: true }).waitFor();
    check(decisions.length === 1 && decisions[0].proposal_id === drafts[0].id && decisions[0].approve === true, 'La confirmación no correspondió a la propuesta');
    for (const width of [1440, 768, 390, 320]) {
      await tab.setViewportSize({ width, height: 850 });
      check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `El asistente desborda a ${width} px`);
      const attachmentButton = await tab.locator('.assistant-attachment').boundingBox();
      check(attachmentButton?.width > 100, `El botón de adjuntar se comprime a ${width} px`);
      await tab.screenshot({ path: `.playwright-mcp/adamia-memoria-${width}.png`, fullPage: true });
    }
    await note.fill('');
    await b('Eliminar memoria').click();
    await tab.getByText('Memoria eliminada.', { exact: true }).waitFor();
    check(!await savedMemory.isVisible() && !studyMemory, 'La memoria eliminada seguía disponible');
    check(errors.length === 0, 'Errores del navegador');
    return { ok: true, submissions: submissions.length, explicitConfirmations: decisions.length, memoryLifecycle: true, widths: [1440, 768, 390, 320] };
  } catch (error) {
    return { ok: false, error: error.message, errors };
  } finally { await device.close(); }
}
