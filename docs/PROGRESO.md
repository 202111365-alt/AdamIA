# Progreso funcional de AdamIA

## Activación de Google y QR

OTP institucional, Resend y RLS en las diez tablas están confirmados en el proyecto. La consulta pública de Auth devolvió Google desactivado y `/auth/v1/authorize` respondió `validation_failed` con `Unsupported provider: provider is not enabled`. La comprobación de `adam-qr` respondió `404 NOT_FOUND`. Habilitar Google y desplegar QR requiere acceso administrativo al proyecto `ifsckqkuejbgtrjscugh`.

### Google

1. En [Clientes OAuth de Google Cloud](https://console.cloud.google.com/auth/clients), crea un cliente **Web application**. Agrega la URI autorizada `https://ifsckqkuejbgtrjscugh.supabase.co/auth/v1/callback`. Si la audiencia está en **Testing**, agrega la cuenta institucional en [Audience](https://console.cloud.google.com/auth/audience). Si la organización de Google Workspace permite elegir **Internal**, úsala para una app de la URP. [Guía de Google para Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
2. En [Authentication → Sign In / Providers](https://supabase.com/dashboard/project/ifsckqkuejbgtrjscugh/auth/providers), activa **Google** y guarda el **Client ID** y **Client Secret** de ese cliente. El secreto se introduce en el panel de Supabase.
3. En [Authentication → URL Configuration](https://supabase.com/dashboard/project/ifsckqkuejbgtrjscugh/auth/url-configuration), añade `http://localhost:5173/auth/callback` y, si lo usas, `http://127.0.0.1:5173/auth/callback`. Para un despliegue añade también `https://<dominio-de-adamia>/auth/callback` y fija **Site URL** al origen HTTPS. [Redirecciones de Auth](https://supabase.com/docs/guides/auth/redirect-urls).
4. Comprueba que **Authentication → Hooks → Before User Created** utiliza `public.adam_before_user_created`. Entra con Google usando la **misma dirección institucional verificada** con la que entraste por OTP. Supabase enlaza ambas identidades al mismo usuario y el apodo y los datos permanecen asociados a ese ID. [Vinculación de identidades](https://supabase.com/docs/guides/auth/auth-identity-linking).

### QR

1. Si las primeras cuatro migraciones se aplicaron en el panel, ejecuta **únicamente** [la quinta migración](../supabase/migrations/20261203000500_adam_qr_identificador.sql) en el [SQL Editor del proyecto](https://supabase.com/dashboard/project/ifsckqkuejbgtrjscugh/sql/new). Esta actualización hace que la base de datos genere el identificador y evita registrar de nuevo un QR usado. Para llevar el historial con CLI, concilia primero los cambios aplicados en el panel. [Historial de migraciones](https://supabase.com/docs/guides/deployment/database-migrations).
2. En los [secretos de Edge Functions](https://supabase.com/dashboard/project/ifsckqkuejbgtrjscugh/functions/secrets), guarda `ADAM_APP_ORIGIN` con el origen HTTPS de AdamIA. Para iniciar también desde la computadora con Vite, agrega su origen exacto separado por comas, por ejemplo `https://<dominio-de-adamia>,http://localhost:5173`. Desde el repositorio y con [Supabase CLI autenticada](https://supabase.com/docs/guides/functions/deploy), ejecuta:

   ```sh
   supabase functions deploy adam-qr --project-ref ifsckqkuejbgtrjscugh --no-verify-jwt
   ```

3. Abre AdamIA por HTTPS desde la computadora y el celular. Si generas el QR desde localhost, fija `VITE_ADAM_PUBLIC_ORIGIN=https://<dominio-de-adamia>` y reinicia Vite. El dominio debe servir la misma app y conectar al mismo proyecto. El celular debe tener una sesión URP activa en ese origen. Escanea el QR, escribe en el celular el código de seis dígitos de la computadora y aprueba el acceso. El QR caduca en tres minutos y admite un único canje.

### Perfil y pruebas

- La ventana inicial se muestra cuando `adam_preferences.name` está vacío. El nombre se guarda por `user_id`, aparece en el saludo y se cambia en **Configuración → Mi perfil**. No requiere una columna nueva.
- Pasaron las pruebas unitarias y PostgreSQL, la compilación y Playwright. Playwright intercepta Supabase y prueba Google con PKCE sobre la misma cuenta OTP, la edición del apodo, un segundo dispositivo y el canje QR. PostgreSQL comprueba aislamiento, caducidad, límites de intentos y rechazo de reutilización. El OAuth real y el QR en el proyecto siguen pendientes de activación.

## 3 de diciembre de 2026

- Diseño aprobado publicado en `origin/frontend/adamia-interacciones`. GitHub confirmó el hash `d1c1b145aca1dd87ec2d3b60be8b32bbd5636a24`.
- El desarrollo funcional continúa en `feature/adamia-funcional`, sobre el mismo diseño.
- La base del acceso institucional y el almacenamiento académico está en `supabase/migrations/20261203000100_adam_academico.sql`. Auth protege las rutas y las políticas de PostgreSQL aíslan cuentas verificadas de `@urp.edu.pe`. Los cambios de tareas y sus eventos de calendario se aplican juntos.
- No se cargan cursos, actividades, notas ni conversaciones de demostración. Las preferencias de apariencia se guardan por cuenta.
- Calificaciones ponderadas y simulador con meta editable. PostgreSQL impide superar el 100 % de peso por curso. El estudio se registra en minutos.
- Recordatorios programables y alertas de entregas próximas o vencidas dentro de AdamIA. Los avisos se actualizan mientras la aplicación está abierta. No se envían correos ni notificaciones externas.
- Acceso QR entre dispositivos. El QR contiene un identificador público. La aprobación requiere una sesión URP y el código que aparece en el otro navegador. El canje es de un solo uso, requiere una prueba de 256 bits y caduca en tres minutos. La Edge Function `adam-qr` debe desplegarse en el proyecto.
- Historial privado del asistente. Las preguntas se guardan aunque no esté activo el proveedor. La Edge Function `adam-chat` prepara la conexión con la API Responses, valida el propietario de cada mensaje, limita la frecuencia y registra una sola respuesta por solicitud.

## Entorno y comprobaciones

El identificador del proyecto destino es `ifsckqkuejbgtrjscugh`. La clave publicable local está configurada. Las comprobaciones con esa clave son de lectura y el entorno no dispone de una sesión administrativa de Supabase.

```sh
npm ci
npm test
npm run build
npm run dev
```

## Activación del proyecto Supabase

1. En **Settings → API Keys**, copia la clave **Publishable** del proyecto. Crea `.env.local` a partir de `.env.example` y completa `VITE_SUPABASE_PUBLISHABLE_KEY`. El valor de `VITE_SUPABASE_URL` ya apunta a `https://ifsckqkuejbgtrjscugh.supabase.co`. Vite rechaza la clave de servicio y los nombres de secretos conocidos con prefijo `VITE_`. [Claves públicas y privadas](https://supabase.com/docs/guides/getting-started/api-keys).
2. Desde la rama funcional, inicia sesión en la CLI de Supabase y revisa el historial antes de aplicar las cuatro migraciones. Si la CLI informa diferencias con migraciones anteriores del proyecto, compara los historiales antes de aplicar cambios. Las tablas de AdamIA usan el prefijo `adam_`. [Migraciones de base de datos](https://supabase.com/docs/guides/deployment/database-migrations).

   ```sh
   supabase init
   supabase login
   supabase link --project-ref ifsckqkuejbgtrjscugh
   supabase migration list
   supabase db push --dry-run
   supabase db push
   ```

3. En **Authentication → Hooks**, habilita **Before User Created** como función Postgres y selecciona `public.adam_before_user_created`. Esto limita las altas del proyecto a Google o correo con el dominio URP. La aplicación y sus tablas también bloquean cuentas externas preexistentes. Si el proyecto Supabase atiende a otra aplicación, revisa con su responsable el impacto del hook antes de activarlo. [Hook de alta](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook).
4. En **Authentication → URL Configuration**, fija **Site URL** al origen HTTPS de AdamIA y agrega `https://tu-dominio/auth/callback` a las redirecciones. Para pruebas locales agrega `http://localhost:5173/auth/callback`. Configura el hosting de la SPA para servir `index.html` también en rutas como `/auth/callback`, `/auth/qr` y `/cuenta`.
5. En Google Cloud crea un cliente OAuth **Web application**. Registra `https://ifsckqkuejbgtrjscugh.supabase.co/auth/v1/callback` como URI de redirección autorizada. En **Authentication → Sign In / Providers → Google**, habilita el proveedor y pega el client ID y su secreto en Supabase. Si la organización URP controla el cliente de Google Workspace, puede limitar la audiencia a **Internal**. [Google OAuth en Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
6. Habilita **Email** y conserva la confirmación de correo. En **Authentication → Email Templates**, incluye `{{ .Token }}` en **Confirm sign up** y **Magic link or OTP**. Usa un código de seis dígitos, con caducidad de 300 segundos y al menos 60 segundos entre envíos. Configura **Custom SMTP** con un remitente autorizado para entregar OTP a estudiantes fuera del equipo de Supabase. [OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
7. En **Edge Functions → Secrets**, fija `ADAM_APP_ORIGIN` al origen HTTPS de AdamIA, sin barra final. Para permitir también desarrollo, usa una lista separada por comas de orígenes exactos. Despliega las funciones con los comandos siguientes. `adam-qr` verifica el secreto de un navegador aún anónimo. `adam-chat` valida la sesión con Auth y verifica la propiedad del mensaje. Las credenciales de administración provienen del entorno de Edge Functions.

   ```sh
   supabase functions deploy adam-qr --project-ref ifsckqkuejbgtrjscugh --no-verify-jwt
   supabase functions deploy adam-chat --project-ref ifsckqkuejbgtrjscugh --no-verify-jwt
   ```

8. Para activar IA, carga `ADAM_AI_API_KEY` y `ADAM_AI_MODEL` como secretos de Edge Functions y compila el frontend con `VITE_ADAM_AI_ENABLED=true`. El proveedor recibe la consulta y parte del historial; la aplicación no adjunta las notas, el calendario ni el correo. Hasta habilitarlo, la pregunta queda guardada sin respuesta simulada. [API Responses](https://developers.openai.com/api/reference/resources/responses/methods/create).
9. Desde un origen HTTPS accesible por ambos dispositivos, prueba Google y OTP con dos cuentas URP, canjea un QR desde el teléfono y confirma que cada cuenta solo ve sus propios registros. El QR usa el origen actual, por lo que un teléfono separado no puede abrir el localhost de una computadora.

## Alcance de los avisos

Los recordatorios aparecen en el centro de avisos de la aplicación. Para entregarlos con la aplicación cerrada haría falta configurar un canal externo y un proceso programado. Por ahora, el asistente funciona como historial y solo consulta al proveedor si se configura y se habilita explícitamente.

## Verificación local

- `npm test`: dominio, rutas de retorno, claves públicas, cálculos ponderados y migraciones en PostgreSQL con PGlite. Se comprobaron RLS entre dos usuarios, cuentas no verificadas, cruces de datos, peso máximo, sincronización del calendario, QR de un solo uso e idempotencia del asistente.
- `npm run build`: TypeScript y Vite.
- `tests/playwright.mjs`: Playwright probó la navegación y los flujos de Google, OTP y QR con respuestas HTTP interceptadas. También comprobó persistencia de cursos, tareas, notas, recordatorios e historial, y el panel en 1440, 768 y 390 px. Ejecuta el archivo con Playwright MCP contra Vite en el puerto 5193 usando `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_playwright_fixture` y `VITE_ADAM_PUBLIC_ORIGIN=https://adamia-browser.example`. El archivo intercepta todas las solicitudes al proyecto y usa datos exclusivos de la prueba.
- Pendiente de comprobar en vivo: callback de Google, Edge Functions desplegadas y canje QR contra el proyecto real. La prueba de IA real queda pendiente hasta que exista una configuración del proveedor.
