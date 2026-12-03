# Progreso funcional de AdamIA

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

El identificador del proyecto destino es `ifsckqkuejbgtrjscugh`. Este entorno no tiene una clave publicable ni una sesión administrativa de Supabase. Las comprobaciones locales no realizan cambios en el proyecto remoto.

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

- `npm test`: dominio, rutas de retorno, claves públicas, cálculos ponderados y cuatro migraciones en PostgreSQL con PGlite. Se comprobaron RLS entre dos usuarios, cuentas no verificadas, cruces de datos, peso máximo, sincronización del calendario, QR de un solo uso e idempotencia del asistente.
- `npm run build`: TypeScript y Vite.
- `tests/playwright.mjs`: Playwright probó la navegación y los flujos de Google, OTP y QR con respuestas HTTP interceptadas. También comprobó persistencia de cursos, tareas, notas, recordatorios e historial, y el panel en 1440, 768 y 390 px. Ejecutar el archivo con el navegador Playwright MCP contra Vite en el puerto 5175 usando la clave de prueba `sb_publishable_playwright_fixture`. El archivo intercepta todas las solicitudes al proyecto y no utiliza cuentas reales.
- Pendiente de comprobar en vivo: envío de OTP, callback de Google, Edge Functions desplegadas y canje QR contra el proyecto real. La prueba de IA real queda pendiente hasta que exista una configuración del proveedor.
