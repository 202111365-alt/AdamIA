export default async function checkAssistant(page, app = 'http://127.0.0.1:5173') {
  const db = process.env.ADAM_TEST_SUPABASE_URL || 'https://adamia-qa.supabase.co';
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
  let modelAvailable = true;
  let failureStatus = 0;
  let preferences = { name: 'Estudiante QA', user_id: user.id, semester: '', theme: 'dark', notifications: true, sidebar_pinned: false,
    passing_grade: 11, accent: null, chat_academic: false, chat_history: false, chat_study_memory: false };
  let consentColumnRetries = 0;
  const drafts = [], messages = [], submissions = [], decisions = [];
  const trace = { id: crypto.randomUUID(), status: 'completed', durationMs: 42, model: null, tokens: 0,
    steps: ['data', 'detector', 'explainer', 'advisor', 'followup'].map(agent => ({
      agent, status: 'completed', durationMs: 2, operation: 'Etapa de prueba', input: 'Entrada de prueba', output: 'Resultado de prueba',
    })) };
  const b = (name) => tab.getByRole('button', { name, exact: true });
  const check = (pass, message) => { if (!pass) throw new Error(message); };
  const errors = [];
  tab.on('pageerror', error => errors.push(error.message));
  tab.on('console', message => {
    const expected = message.location().url.includes('/adam_preferences') && /\b400\b/.test(message.text())
      || message.location().url.includes('/adam-chat') && /\b(429|503)\b/.test(message.text());
    if (message.type() === 'error' && !expected) errors.push(message.text());
  });
  const handleRoute = (route) => {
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
    if (path.endsWith('/adam_preferences')) {
      if (req.method() === 'POST') {
        const changes = req.postDataJSON();
        if ('chat_consent' in changes) {
          consentColumnRetries++;
          return reply({ code: 'PGRST204', message: "Could not find the 'chat_consent' column in the schema cache" }, 400);
        }
        preferences = { ...preferences, ...changes };
        return reply(undefined, 201);
      }
      return reply([preferences]);
    }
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
    if (path.endsWith('/adam-chat') || path.endsWith('/__adam-ai-chat')) {
      if (req.method() === 'GET') return reply({ available: modelAvailable, privateInput: modelAvailable, studyMemory: true, coreActions: true, academicAgents: true, academicQueries: true, documents: true, images: true, pdf: true });
      submissions.push(req.postDataJSON());
      const id = crypto.randomUUID();
      if (failureStatus) return reply({}, failureStatus);
      const question = messages.find(message => message.id === submissions.at(-1).messageId)?.content;
      const answer = question?.includes('Singleton') ? 'Singleton mantiene una única instancia y ofrece un punto de acceso a ella.'
        : question?.includes('mis notas de Cálculo') ? 'Cálculo · Control QA: 16/20 (peso 20 %).' : null;
      if (answer) {
        messages.push({ id, thread_id: threadId, role: 'assistant', content: answer, created_at: new Date().toISOString() });
        return reply({ saved: true });
      }
      if (submissions.at(-1).academicOnly) {
        messages.push({ id, thread_id: threadId, role: 'assistant', content: 'Tienes 1 curso en esta consulta.\n• Cálculo',
          created_at: new Date().toISOString() });
        return reply({ saved: true });
      }
      messages.push({ id, thread_id: threadId, role: 'assistant', content: submissions.length === 1 ? 'Respuesta de prueba de interfaz.' : 'Revisa esta propuesta.',
        created_at: new Date().toISOString(), agent_execution: submissions.length === 2 ? trace : null });
      if (submissions.length === 1 && submissions[0].stream === true) return route.fulfill({
        headers: { 'access-control-allow-origin': '*', 'content-type': 'text/event-stream' },
        body: 'data: {"delta":"Respuesta de prueba"}\n\ndata: {"delta":" de interfaz."}\n\ndata: {"saved":true,"status":200}\n\n',
      });
      if (submissions.length === 2) drafts.push({ id: crypto.randomUUID(), message_id: id, thread_id: threadId, kind: 'core.batch',
        status: 'pending', payload: { actions: [{ summary: 'Crear tarea «Ejercicio temporal»' }] } });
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
    if (path.endsWith('/adam_messages')) {
      const columns = new URL(req.url()).searchParams.get('select')?.split(',');
      return reply(messages.map(row => Object.fromEntries(Object.entries(row).filter(([column]) => columns?.includes(column)))));
    }
    if (path.endsWith('/adam_chat_proposals')) return reply(drafts);
    return reply([]);
  };
  await device.route(db + '/**', handleRoute);
  await device.routeWebSocket(db.replace(/^https:/, 'wss:') + '/**', () => {});
  await device.route('http://127.0.0.1:54323/functions/v1/adam-chat', handleRoute);
  await device.route(app + '/__adam-ai-chat', handleRoute);

  try {
    await tab.goto(app + `/asistente?curso=${courseId}`);
    await b('Ingresar con un código por correo').click();
    await tab.getByLabel('Correo institucional').fill(user.email);
    await b('Enviar código').click();
    await tab.getByLabel('Código de acceso').fill('654321');
    await b('Verificar código').click();
    await tab.getByText('IA habilitada', { exact: true }).waitFor();
    check(await tab.getByRole('checkbox').count() === 0, 'El chat todavía muestra permisos');
    await tab.getByRole('link', { name: 'Privacidad del asistente' }).click();
    const academic = tab.getByLabel(/Permitir que AdamIA use mis cursos/);
    const memory = tab.getByLabel('Usar conversaciones y análisis privados anteriores');
    const savedMemory = tab.getByLabel('Usar y gestionar mi memoria de estudio');
    const note = tab.getByLabel('Mi nota de estudio');
    const noteText = 'Prefiero estudiar con ejemplos en sesiones de 30 minutos.';
    await savedMemory.waitFor();
    check(!await academic.isChecked() && !await memory.isChecked() && !await savedMemory.isChecked(), 'El consentimiento estaba marcado por defecto');
    await academic.check();
    await savedMemory.check();
    await b('Guardar cambios').click();
    await tab.getByText('Cambios guardados', { exact: true }).waitFor();
    await tab.getByText('Memoria de estudio', { exact: true }).click();
    await note.fill(noteText);
    await b('Guardar memoria').click();
    await tab.getByText('Memoria guardada.', { exact: true }).waitFor();
    await tab.reload();
    await savedMemory.waitFor();
    await tab.getByText('Memoria de estudio', { exact: true }).click();
    check(await note.inputValue() === noteText, 'La memoria guardada no reapareció al recargar');
    check(await academic.isChecked() && !await memory.isChecked() && await savedMemory.isChecked(), 'El permiso no persistió al recargar');
    check(consentColumnRetries === 1, 'El portal no usó las columnas de privacidad disponibles en el esquema anterior');
    await tab.goto(app + `/asistente?curso=${courseId}`);
    const pick = tab.waitForEvent('filechooser');
    await b('Adjuntar archivos').click();
    await (await pick).setFiles([
      { name: 'Apuntes.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('interfaz Word') },
      { name: 'Retirar.txt', mimeType: 'text/plain', buffer: Buffer.from('archivo a retirar') },
    ]);
    await tab.getByText('Apuntes.docx', { exact: true }).waitFor();
    const drag = await tab.evaluateHandle(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['interfaz Excel'], 'Notas.xlsx', { type: 'application/octet-stream' }));
      return transfer;
    });
    await tab.locator('.assistant-drop').dispatchEvent('dragenter', { dataTransfer: drag });
    check(await tab.locator('.assistant-drop-indicator').isVisible(), 'No aparece la zona para soltar');
    await tab.locator('.assistant-drop').dispatchEvent('drop', { dataTransfer: drag });
    await b('Quitar Retirar.txt').click();
    await tab.getByText('Notas.xlsx', { exact: true }).waitFor();
    check(await tab.getByText('Retirar.txt', { exact: true }).count() === 0, 'El archivo retirado sigue en el compositor');
    await tab.getByLabel('Tu pregunta').fill('Compara mis dos archivos.');
    for (const width of [1440, 768, 390]) {
      await tab.setViewportSize({ width, height: 850 });
      check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `El asistente desborda a ${width} px`);
      check(await b('Adjuntar archivos').isVisible() && await b('Quitar Notas.xlsx').isVisible(), 'Los controles de archivo desaparecieron');
      await tab.screenshot({ path: `.playwright-mcp/adamia-compositor-${width}.png`, fullPage: true });
    }
    await b('Enviar consulta').click();
    await tab.getByText('Respuesta de prueba de interfaz.', { exact: true }).waitFor();
    check(submissions[0].attachments.map(item => item.name).join(',') === 'Apuntes.docx,Notas.xlsx', 'La solicitud no incluyó los dos adjuntos');
    check(submissions[0].stream === true, 'El cliente no solicitó respuesta progresiva');
    check(messages.some(message => message.content.includes('Compara mis dos archivos.')), 'Se perdió el comentario');
    check(!Object.keys(submissions[0]).some(key => key.startsWith('share')), 'El navegador envió permisos junto con la consulta');
    await tab.getByLabel('Tu pregunta').fill('Analiza mis notas y crea un plan de estudio.');
    await b('Enviar consulta').click();
    await tab.getByText('Ver ejecución de agentes', { exact: true }).click();
    await tab.getByText('Agente de seguimiento', { exact: true }).waitFor();
    await tab.reload();
    await tab.getByText('Ver ejecución de agentes', { exact: true }).click();
    for (const name of ['de datos', 'detector', 'explicador', 'orientador', 'de seguimiento']) {
      await tab.getByText(`Agente ${name}`, { exact: true }).waitFor();
    }
    check(await tab.locator('.agent-execution').getByText(trace.id, { exact: true }).isVisible(), 'La traza persistida cambió al recargar');
    for (const width of [1440, 768, 390]) {
      await tab.setViewportSize({ width, height: 850 });
      check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `El visor desborda a ${width} px`);
      await tab.locator('.agent-execution').screenshot({ path: `.playwright-mcp/adamia-traza-${width}.png` });
    }
    await b('Revisar y confirmar').click();
    check(submissions[1].courseId === courseId && !submissions[1].attachments, 'La nueva consulta no debería reenviar los archivos');
    check(decisions.length === 0, 'El asistente escribió antes de la confirmación');
    await b('Cancelar').click();
    check(decisions.length === 0, 'Cancelar envió una operación');
    await b('Revisar y confirmar').click();
    await b('Aplicar cambio').click();
    await tab.getByText('Cambio aplicado.', { exact: true }).waitFor();
    check(decisions.length === 1 && decisions[0].proposal_id === drafts[0].id && decisions[0].approve === true, 'La confirmación no correspondió a la propuesta');
    modelAvailable = false;
    await tab.evaluate(() => window.dispatchEvent(new Event('focus')));
    await tab.getByText('Análisis de datos', { exact: true }).waitFor();
    await tab.getByLabel('Tu pregunta').fill('dime que cursos llevo');
    await b('Enviar consulta').click();
    const catalog = tab.getByText(/Tienes 1 curso en esta consulta.[\s\S]*Cálculo/);
    await catalog.waitFor();
    check(submissions.length === 3 && submissions[2].academicOnly, 'La lista de cursos no usó la ruta sin modelo');
    await tab.reload();
    await catalog.waitFor();
    await tab.getByLabel('Tu pregunta').fill('¿Cuáles son mis notas de Cálculo?');
    await b('Enviar consulta').click();
    await tab.getByText('Cálculo · Control QA: 16/20 (peso 20 %).', { exact: true }).waitFor();
    check(submissions.at(-1).academicOnly && submissions.at(-1).courseId === courseId, 'La nota no usó el contexto académico seleccionado');
    modelAvailable = true;
    await tab.evaluate(() => window.dispatchEvent(new Event('focus')));
    await tab.getByText('IA habilitada', { exact: true }).waitFor();
    failureStatus = 429;
    await tab.getByLabel('Tu pregunta').fill('¿Qué es el patrón Singleton?');
    await b('Enviar consulta').click();
    await tab.getByRole('status').getByText(/Alcanzaste el límite de consultas/).waitFor();
    const failedMessageId = submissions.at(-1).messageId;
    failureStatus = 503;
    await b('Solicitar respuesta').click();
    await tab.getByRole('status').getByText(/Tu pregunta quedó guardada.*no pudo responder/).waitFor();
    failureStatus = 0;
    await b('Solicitar respuesta').click();
    await tab.getByText('Singleton mantiene una única instancia y ofrece un punto de acceso a ella.', { exact: true }).waitFor();
    check(submissions.slice(-3).every(submission => submission.messageId === failedMessageId && !submission.academicOnly), 'El reintento duplicó la pregunta o cambió de modo');
    check(messages.filter(message => message.role === 'user' && message.content.includes('Singleton')).length === 1, 'La pregunta reintentada se duplicó en el historial');
    check(errors.length === 0, 'Errores del navegador');
    return { ok: true, submissions: submissions.length, explicitConfirmations: decisions.length, multipleFiles: true, persistedPrivacy: true, widths: [1440, 768, 390] };
  } catch (error) {
    return { ok: false, error: error.message, errors };
  } finally { await device.close(); }
}
