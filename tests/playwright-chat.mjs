export default async function checkAssistant(page, app = 'http://127.0.0.1:5173') {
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
  let modelAvailable = true;
  let preferences = { name: 'Estudiante QA', user_id: user.id, semester: '', theme: 'dark', notifications: true, sidebar_pinned: false,
    passing_grade: 11, accent: null, chat_academic: false, chat_history: false, chat_study_memory: false };
  const drafts = [], messages = [], submissions = [], decisions = [];
  const availabilityPrompt = '¿Qué días y horas tienes disponibles para estudiar durante los próximos siete días?';
  const b = (name) => tab.getByRole('button', { name, exact: true });
  const check = (pass, message) => { if (!pass) throw new Error(message); };
  const errors = [];
  tab.on('pageerror', error => errors.push(error.message));
  tab.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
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
      if (req.method() === 'POST') { preferences = { ...preferences, ...req.postDataJSON() }; return reply(undefined, 201); }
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
    if (path.endsWith('/adam-chat')) {
      if (req.method() === 'GET') return reply({ available: modelAvailable, privateInput: modelAvailable, academicAgents: true,
        studyMemory: true, coreActions: modelAvailable, documents: modelAvailable, images: modelAvailable, pdf: modelAvailable });
      submissions.push(req.postDataJSON());
      const id = crypto.randomUUID();
      if (submissions.length >= 3) {
        const prepared = submissions.length === 4;
        const status = prepared ? 'completed' : 'needs_input';
        const steps = ['core', 'data', 'detector', 'explainer', 'advisor', ...(prepared ? ['followup'] : [])].map(agent => ({
          agent, operation: 'Operación de la fixture', status, durationMs: 1, input: 'Resumen de entrada', output: 'Resumen de resultado',
          ...(prepared && ['explainer', 'advisor'].includes(agent) && { modelAttempts: [
            { model: 'modelo-fixture', provider: 'compatible', durationMs: 1, tokens: 8, status: 'completed' },
          ] }),
        }));
        messages.push({ id, thread_id: threadId, role: 'assistant', content: prepared ? 'Tu plan de estudio (hora de Lima).' : availabilityPrompt,
          created_at: new Date().toISOString(), agent_execution: { id: crypto.randomUUID(), status, durationMs: 6,
            model: prepared ? 'modelo-fixture' : null, tokens: prepared ? 16 : 0, steps } });
        if (prepared) drafts.push({ id: crypto.randomUUID(), message_id: id, thread_id: threadId, kind: 'core.batch', status: 'pending',
          payload: { actions: [{ summary: 'Crear evento de estudio' }, { summary: 'Crear tarea de repaso' }] } });
        return reply({ saved: true });
      }
      messages.push({ id, thread_id: threadId, role: 'assistant', content: submissions.length === 1 ? 'Respuesta de prueba de interfaz.' : 'Revisa esta propuesta.', created_at: new Date().toISOString() });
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
    if (path.endsWith('/adam_messages')) return reply(messages);
    if (path.endsWith('/adam_chat_proposals')) return reply(drafts);
    return reply([]);
  };
  await device.route(db + '/**', handleRoute);
  await device.route('http://127.0.0.1:54323/functions/v1/adam-chat', handleRoute);

  try {
    await tab.goto(app + `/asistente?curso=${courseId}`);
    await tab.getByLabel('Correo institucional').fill(user.email);
    await b('Enviar código').click();
    await tab.getByLabel('Código de acceso').fill('654321');
    await b('Verificar código').click();
    await tab.getByText('IA habilitada', { exact: true }).waitFor();
    check(await tab.getByRole('checkbox').count() === 0, 'El chat todavía muestra permisos');
    await tab.getByRole('link', { name: 'Privacidad del asistente' }).click();
    const academic = tab.getByLabel('Usar mi contexto académico y preparar acciones');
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
    await tab.getByLabel('Tu pregunta').fill('Crea una tarea para resolver el ejercicio.');
    await b('Enviar consulta').click();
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
    await tab.reload();
    await tab.getByText('Planificador disponible', { exact: true }).waitFor();
    await tab.getByLabel('Tu pregunta').fill('Analiza mis calificaciones y organiza un horario de estudio.');
    await b('Enviar consulta').click();
    await tab.getByText(availabilityPrompt, { exact: true }).waitFor();
    const waiting = tab.locator('.conversation-message').filter({ hasText: availabilityPrompt });
    await waiting.getByText('Ver ejecución de agentes', { exact: true }).click();
    check(await waiting.getByText('Sin llamada a un modelo · 0 tokens', { exact: true }).isVisible(), 'El visor no distingue una ejecución sin modelo');
    await tab.getByLabel('Tu pregunta').fill('lunes 18:00–20:00');
    await b('Enviar consulta').click();
    const plan = tab.locator('.conversation-message').filter({ hasText: 'Tu plan de estudio (hora de Lima).' });
    await plan.getByText('Ver ejecución de agentes', { exact: true }).click();
    await plan.getByText('Agente de seguimiento', { exact: true }).waitFor();
    check(await plan.getByText('Modelo modelo-fixture · 16 tokens', { exact: true }).isVisible(), 'El visor no muestra el modelo y consumo totales');
    check(await plan.getByText(/modelo-fixture · compatible · .* · 8 tokens · Decisión válida/).count() === 2, 'Falta el detalle de alguna llamada');
    check(decisions.length === 1, 'El plan se guardó sin confirmación');
    for (const width of [1440, 768, 390]) {
      await tab.setViewportSize({ width, height: 850 });
      check(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `El visor desborda a ${width} px`);
      await tab.screenshot({ path: `.playwright-mcp/adamia-agentes-${width}.png` });
    }
    await plan.getByRole('button', { name: 'Revisar y confirmar' }).click();
    const confirmation = tab.getByRole('dialog', { name: 'Confirmar acciones' });
    await confirmation.getByText('Crear evento de estudio', { exact: true }).waitFor();
    await confirmation.getByText('Crear tarea de repaso', { exact: true }).waitFor();
    await b('Aplicar cambio').click();
    await plan.getByText('Cambio aplicado.', { exact: true }).waitFor();
    check(decisions.length === 2 && decisions[1].proposal_id === drafts[1].id, 'La propuesta del plan se confirmó más de una vez');
    await tab.reload();
    await plan.getByText('Ver ejecución de agentes', { exact: true }).click();
    await plan.getByText('Agente de seguimiento', { exact: true }).waitFor();
    check(errors.length === 0, 'Errores del navegador');
    return { ok: true, submissions: submissions.length, explicitConfirmations: decisions.length, multipleFiles: true,
      persistedPrivacy: true, persistedAgentExecution: true, widths: [1440, 768, 390] };
  } catch (error) {
    return { ok: false, error: error.message, errors };
  } finally { await device.close(); }
}
