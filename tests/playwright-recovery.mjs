import assert from 'node:assert/strict';

export default async function checkRecovery(browser, app) {
  for (const teacher of [false, true]) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    try {
      const id = crypto.randomUUID();
      const email = teacher ? 'qa-docente@urp.edu.pe' : 'qa-alumno@urp.edu.pe';
      const stamp = new Date().toISOString();
      const user = { id, email, email_confirmed_at: stamp, created_at: stamp, app_metadata: {}, user_metadata: {}, aud: 'authenticated' };
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url');
      const session = { access_token: [encode({ alg: 'HS256' }), encode({ sub: id, role: 'authenticated', exp }), 'test'].join('.'),
        refresh_token: 'recovery-test', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
      const recoveryCode = '824139';
      let sends = 0;
      let verified = false;
      let password = teacher ? null : 'Clave-inicial-482';
      let updates = 0;
      let revoked = false;
      let roleUnavailable = !teacher;
      const records = teacher ? Array.from({ length: 1001 }, (_, index) => ({
        id: crypto.randomUUID(), teacher_id: id, name: `Alumno ${index + 1}`, course: 'Curso QA', grade: index === 1000 ? 19 : 15,
        email: index === 1000 ? 'adamia.fixture.ultimo@urp.edu.pe' : `estudiante${index + 1}@urp.edu.pe`,
        display_email: index === 1000 ? '202548372@urp.edu.pe' : null,
        sessions: 12, absences: 0, late: 0, updated_at: stamp,
      })) : [];
      let searchedServer = false;
      const teacherPrompts = [];
      await context.routeWebSocket(process.env.ADAM_TEST_SUPABASE_URL.replace(/^https:/, 'wss:') + '/**', () => {});
      await context.route(process.env.ADAM_TEST_SUPABASE_URL + '/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
          'access-control-allow-methods': 'GET,POST,PUT,OPTIONS' };
        const reply = (json, status = 200) => route.fulfill({ status, headers, ...(json === undefined ? {} : { json }) });
        if (request.method() === 'OPTIONS') return reply(undefined, 204);
        if (path.endsWith('/recover')) {
          const fields = request.postDataJSON();
          assert.equal(fields.email, email);
          sends++;
          return reply({});
        }
        if (path.endsWith('/otp')) assert.fail('La recuperación debe usar el endpoint nativo de Supabase.');
        if (path.endsWith('/verify')) {
          const fields = request.postDataJSON();
          verified = fields.token === recoveryCode && fields.email === email && fields.type === 'recovery';
          return verified ? reply(session) : reply({ code: 'otp_expired' }, 403);
        }
        if (path.endsWith('/user')) {
          if (request.method() === 'PUT') {
            assert.match(request.headers().authorization, /^Bearer /);
            assert.equal(verified, true);
            password = request.postDataJSON().password;
            updates++;
          }
          return reply(user);
        }
        if (path.endsWith('/logout')) { revoked = true; return reply(undefined, 204); }
        if (path.endsWith('/token')) {
          return request.postDataJSON().password === password
            ? reply(session) : reply({ code: 'invalid_credentials', message: 'Invalid login credentials' }, 400);
        }
        if (path.endsWith('/adam_preferences')) return reply([{ user_id: id, name: 'Cuenta QA', theme: 'light' }]);
        if (path.endsWith('/adam_teachers')) {
          assert.equal(url.searchParams.get('user_id'), `eq.${id}`);
          return roleUnavailable ? reply({ code: '42501' }, 403) : reply(teacher ? [{ user_id: id }] : []);
        }
        if (path.endsWith('/adam_teacher_rules')) return reply(null);
        if (path.endsWith('/adam-teacher-chat')) {
          if (request.method() === 'GET') return reply({ available: true, presentation: true, privateInput: false, provider: 'gemini' });
          const prompt = request.postDataJSON();
          teacherPrompts.push(prompt);
          return reply({ answer: 'Lanza dos monedas y cuenta las cuatro combinaciones posibles.', mode: 'model', recordIds: [] });
        }
        if (path.endsWith('/adam_teacher_records')) {
          const offset = Number(url.searchParams.get('offset') || 0);
          const limit = Math.min(1000, Number(url.searchParams.get('limit') || 1000));
          const match = [...url.searchParams].find(([, value]) => value.startsWith('ilike.'));
          if (!match) return reply(records.slice(offset, offset + limit));
          searchedServer = true;
          const [column, filter] = match;
          return reply(records.filter(row => String(row[column] ?? '').toLowerCase().includes(filter.slice(7, -1))).slice(offset, offset + limit));
        }
        return reply([]);
      });
      const page = await context.newPage();
      page.setDefaultTimeout(7000);
      await page.goto(app + '/');
      await page.getByRole('link', { name: 'Soy estudiante', exact: true }).waitFor();
      await page.getByRole('link', { name: 'Soy docente', exact: true }).waitFor();
      assert.equal(await page.getByLabel('Correo institucional').count(), 0);
      await page.getByRole('link', { name: teacher ? 'Soy docente' : 'Soy estudiante', exact: true }).click();
      if (teacher) {
        await page.evaluate(() => sessionStorage.setItem('adamia.teacher.sample.session', 'docente@urp.edu.pe'));
        await page.goto(app + '/docente/demo');
        await page.waitForURL(app + '/docente/acceso');
      }
      assert.equal(await page.getByLabel('Correo institucional').inputValue(), '');
      await page.getByLabel('Contraseña', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Ingresar con un código por correo', exact: true }).waitFor();
      await page.getByRole('link',{ name: '¿Olvidaste tu contraseña?' }).click();
      await page.getByRole('heading', { name: 'Recuperar contraseña', exact: true }).waitFor();
      await page.getByLabel('Correo institucional').fill(email);
      await page.getByRole('button', { name: 'Enviar código', exact: true }).click();
      await page.getByLabel('Código de verificación').fill('111111');
      await page.getByRole('button',{ name: 'Verificar código', exact: true }).click();
      await page.getByRole('alert').getByText(/código es incorrecto/).waitFor();
      assert.equal(updates, 0);
      await page.getByRole('button',{ name: 'Reenviar código', exact: true }).click();
      await page.getByRole('alert').getByText(/Espera un minuto/).waitFor();
      assert.equal(sends, 1);
      await page.getByLabel('Código de verificación').fill(recoveryCode);
      await page.getByRole('button',{ name: 'Verificar código', exact: true }).click();
      await page.getByLabel('Nueva contraseña').fill('Clave-recuperada-915');
      await page.getByLabel('Repite la contraseña').fill('Distinta-915');
      await page.getByRole('button',{ name: 'Guardar contraseña', exact: true }).click();
      await page.getByRole('alert').getByText('Las contraseñas no coinciden.').waitFor();
      assert.equal(updates, 0);
      await page.getByLabel('Repite la contraseña').fill('Clave-recuperada-915');
      await page.getByRole('button',{ name: 'Guardar contraseña', exact: true }).click();
      await page.getByRole('status').getByText(/Contraseña actualizada/).waitFor();
      assert.equal(updates, 1);
      assert.equal(revoked, true);
      await page.getByRole('link', { name: 'Volver a iniciar sesión' }).click();
      await page.getByRole('heading', { name: teacher ? 'Ingresa a tu espacio docente' : 'Ingresa a tu espacio académico', exact: true }).waitFor();
      await page.getByLabel('Correo institucional').fill(email);
      await page.getByLabel('Contraseña', { exact: true }).fill('Clave-recuperada-915');
      await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      if (!teacher) {
        await page.getByRole('alert').getByText('No se pudo verificar tu rol con Supabase.').waitFor();
        assert.equal(await page.getByRole('heading', { name: 'Hola, Cuenta QA.', exact: true }).count(), 0);
        roleUnavailable = false;
        await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
      }
      await page.getByRole('heading', { name: teacher ? 'Inicio docente' : 'Hola, Cuenta QA.', exact: true }).waitFor();
      await page.goto(app + (teacher ? '/dashboard' : '/docente/alertas'));
      await page.getByRole('heading', { name: teacher ? 'Acceso estudiantil restringido' : 'Acceso docente pendiente', exact: true }).waitFor();
      await page.getByRole('link', { name: teacher ? 'Ir al portal docente' : 'Ir al portal estudiantil', exact: true }).click();
      await page.getByRole('heading', { name: teacher ? 'Inicio docente' : 'Hola, Cuenta QA.', exact: true }).waitFor();
      if (teacher) {
        await page.locator('.teacher-metrics').getByText('1001', { exact: true }).waitFor();
        await page.locator('.campus-course-list').getByRole('link', { name: /Curso QA/ }).click();
        const serverSearch = page.waitForResponse(response => response.url().includes('ilike.'));
        await page.getByLabel('Buscar estudiante').fill('202548372@urp.edu.pe');
        await page.getByRole('link', { name: /Alumno 1001/ }).waitFor();
        await serverSearch;
        assert.equal(searchedServer, true);
        await page.getByRole('link', { name: /Alumno 1001/ }).waitFor();
        await page.getByText('202548372@urp.edu.pe', { exact: true }).waitFor();
        assert.equal(await page.getByText('adamia.fixture.ultimo@urp.edu.pe', { exact: true }).count(), 0);
        const nav = page.getByRole('navigation', { name: 'Navegación docente', exact: true });
        await nav.getByRole('link', { name: 'Asistente IA', exact: true }).click();
        await page.getByLabel('Tu consulta al asistente docente').fill('que cursos estoy llevando');
        await page.getByRole('button', { name: 'Enviar consulta', exact: true }).click();
        await page.locator('.teacher-ai-message.assistant').getByText(/Tienes 1 curso asignado[\s\S]*Curso QA/).waitFor();
        const question = page.getByLabel('Tu consulta al asistente docente');
        const send = page.getByRole('button', { name: 'Enviar consulta', exact: true });
        await question.fill('dime cual es mi mejor alumno');
        await send.click();
        await page.locator('.teacher-ai-message.assistant').getByText(/La nota actual más alta en Curso QA es 19\/20[\s\S]*Alumno 1001/).waitFor();
        await page.getByRole('checkbox', { name: 'Permito enviar preguntas generales a Gemini.' }).waitFor();
        await question.fill('Prepara un ejercicio con dos monedas.');
        await send.click();
        await page.getByRole('alert').getByText('Autoriza el envío a Gemini para responder esta pregunta.').waitFor();
        assert.equal(teacherPrompts.length, 0);
        await page.getByRole('checkbox', { name: 'Permito enviar preguntas generales a Gemini.' }).check();
        await send.click();
        await page.locator('.teacher-ai-message.assistant').getByText(/cuatro combinaciones posibles/).waitFor();
        assert.deepEqual(teacherPrompts, [{ question: 'Prepara un ejercicio con dos monedas.', scope: {}, history: [], shareData: true }]);
        await nav.getByRole('link', { name: 'Configuración', exact: true }).click();
        await page.getByLabel('Tema', { exact: true }).selectOption('dark');
        await page.getByLabel('Color de acento').fill('#295aa1');
        await page.getByRole('button', { name: 'Aplicar color' }).click();
        await page.reload();
        await page.locator('.teacher-app[data-theme="dark"][data-custom-accent="true"]').waitFor();
        assert.equal(await page.getByLabel('Color de acento').inputValue(), '#295aa1');
        assert.equal(await page.locator('.teacher-app').evaluate(node => getComputedStyle(node).getPropertyValue('--canvas').trim()), '#1b1d21');
        await page.getByRole('button', { name: 'Restablecer color' }).click();
        await page.getByRole('button', { name: 'Modo claro' }).click();
        await page.locator('.teacher-app[data-theme="light"]:not([data-custom-accent])').waitFor();
        assert.equal(await page.getByLabel('Tema', { exact: true }).inputValue(), 'light');
      }
      if (!teacher) await page.getByRole('button', { name: 'Opciones de sesión', exact: true }).click();
      await page.getByRole('link', { name: teacher ? 'Perfil y contraseña docente' : 'Mi perfil', exact: true }).click();
      if (!teacher) await page.getByRole('link', { name: 'Cuenta y contraseña', exact: true }).click();
      await page.getByLabel('Nueva contraseña').fill('Clave-perfil-128');
      await page.getByLabel('Repite la contraseña').fill('Clave-perfil-128');
      await page.getByRole('button', { name: 'Guardar contraseña', exact: true }).click();
      await page.getByRole('status').getByText(/Contraseña guardada/).waitFor();
      assert.equal(password, 'Clave-perfil-128');
      assert.equal(updates, 2);
    } finally { await context.close(); }
  }
}
