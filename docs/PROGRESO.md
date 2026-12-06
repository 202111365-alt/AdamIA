# Progreso funcional de AdamIA

La etapa activa es el desarrollo en Visual Studio Code con inferencia local y Supabase alojado para Auth y datos. La publicación de la interfaz está aplazada.

La [guía del asistente](ASISTENTE-IA.md) documenta los modelos evaluados, los permisos sobre datos privados y los pasos de activación en Supabase.

La [matriz de auditoría funcional](AUDITORIA-FUNCIONAL.md) contiene los resultados del 3 de diciembre de 2026 y distingue Supabase alojado, PostgreSQL local y Playwright.

## Publicación HTTPS

AdamIA usa un código enviado al correo institucional para iniciar sesión. Los enlaces QR antiguos llevan a la pantalla de acceso. La aplicación usa los datos y preferencias guardados en Supabase para cada cuenta.

### Publicar en Cloudflare Pages

[Cloudflare Pages Free](https://developers.cloudflare.com/pages/platform/limits/) es la opción recomendada para esta app estudiantil. El frontend es estático y Supabase sigue gestionando la autenticación y los datos. [Vercel Hobby](https://vercel.com/docs/plans/hobby) también es compatible para proyectos personales de uso no comercial.

1. En [Cloudflare → Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), crea un proyecto **Pages** y elige **Connect to Git**. Autoriza el repositorio `202111365-alt/AdamIA` y selecciona `feature/adamia-funcional` como rama de producción de este sitio. [Conectar Pages con GitHub](https://developers.cloudflare.com/pages/configuration/git-integration/).
2. Selecciona **React (Vite)**, usa `npm run build` como comando y `dist` como carpeta de salida. Deja la raíz en el directorio superior del repositorio. Agrega estas variables de compilación:
   - `NODE_VERSION=24`
   - `VITE_SUPABASE_URL=https://ifsckqkuejbgtrjscugh.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` con la clave publicable del proyecto
3. Publica y copia el origen `https://<tu-proyecto>.pages.dev` que te muestre Cloudflare. Registra el origen HTTPS en Supabase Auth y en `ADAM_APP_ORIGIN` para usar el asistente. [Rutas SPA](https://developers.cloudflare.com/pages/configuration/serving-pages/#single-page-application-spa-rendering)

### Instalar AdamIA

- **Android:** en Chrome, usa **Instalar aplicación** en **Configuración → Instalar AdamIA** o en el menú del navegador.
- **iPhone o iPad:** en Safari, toca **Compartir → Añadir a la pantalla de inicio** y activa **Abrir como app web** si Safari muestra esa opción. [Añadir un sitio en iOS](https://support.apple.com/guide/iphone/iph42ab2f3a7/ios).
- Una ventana instalada puede pedir OTP la primera vez que la abras. Los datos vuelven a cargarse desde Supabase. El service worker solo guarda una página pública de aviso para cuando se pierde la conexión.

## Desarrollo y verificación

### Si falla el envío del código de acceso

Un error HTTP 500 de `/auth/v1/otp` con `unexpected_failure` y `Error sending confirmation email` indica que Auth no pudo enviar el correo. No permite determinar por sí solo la causa exacta. La clave pública del frontend no permite reparar la configuración del servidor.

1. En el panel del proyecto, revisa los registros de **Authentication** correspondientes al intento fallido. Busca el error del proveedor de correo y, si aparece, su identificador de solicitud.
2. Revisa **Authentication → Email → SMTP Settings**: servidor, puerto, usuario, contraseña y remitente autorizado por el proveedor. Comprueba también las restricciones de destinatarios, las cuotas y los registros del proveedor. Si existe un **Send Email Hook**, revisa sus registros y configuración.
3. El servicio de correo integrado solo permite enviar a direcciones autorizadas del equipo de Supabase. Para permitir el acceso de estudiantes, configura SMTP propio o un Send Email Hook. No basta con que el correo termine en `@urp.edu.pe`.
4. Para el acceso con código, la plantilla de correo correspondiente debe incluir `{{ .Token }}`. Tras corregir el envío, solicita un código y verifica que llegue y permita iniciar sesión.

Documentación oficial: [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [códigos de error](https://supabase.com/docs/guides/auth/debugging/error-codes) y [plantillas de correo](https://supabase.com/docs/guides/auth/auth-email-templates). Las credenciales SMTP se configuran en Supabase, nunca en variables `VITE_`.

- Rama de desarrollo `feature/adamia-funcional`. El diseño base fue publicado en `frontend/adamia-interacciones` con el commit `d1c1b14`.
- Las tareas y sus eventos sincronizados, las notas ponderadas, los recordatorios y el historial mantienen las políticas de acceso por usuario. El asistente conserva el historial aunque el proveedor de IA esté desactivado.
- `npm test` verifica dominios, calificaciones, el manifiesto, la separación de datos entre cuentas, la caducidad del QR y el rechazo de reutilización en PostgreSQL con PGlite.
- `npm run build` verifica TypeScript y genera el sitio en `dist`.
- `tests/playwright.mjs` prueba el acceso por correo, la redirección de enlaces QR antiguos, la persistencia de datos y la navegación adaptable con Supabase interceptado. Usa una compilación con `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_playwright_fixture`, servida con `npm run preview -- --host 127.0.0.1 --port 5195`.
- Las respuestas de `adam-chat` requieren configurar el proveedor de IA mediante secretos de servidor.

## Integración y memoria de estudio

- La fusión `09465c6` preserva ambos historiales. Los tres commits paralelos terminaban en árboles idénticos antes del avance local del asistente, que se conservó al resolver los siete conflictos.
- El asistente guarda una nota editable por estudiante. Su uso se autoriza por consulta, de forma independiente del historial de otros chats. Las consultas académicas iniciadas desde un curso usan sus evaluaciones, entregas y exámenes.
- Las migraciones pendientes ya se aplicaron y la prueba SQL alojada confirmó el aislamiento de la memoria y del curso. La etapa local usa el esquema actual. El despliegue anterior de `adam-chat` queda reservado para una futura publicación.

## Etapas de desarrollo

1. Validación local completada con dos sesiones sintéticas reales en Supabase, inferencia local, memoria por estudiante, contexto académico, PDF e imagen. Las respuestas se guardaron en el historial de prueba y las cuentas temporales se eliminaron. [Guía de desarrollo](ASISTENTE-IA.md#desarrollo-local-con-supabase-alojado)
2. Desarrollar de forma progresiva modo examen, calculadora con fórmulas personalizables, planificador inteligente, biblioteca de documentos por curso, Pomodoro y análisis de riesgo. Cada función tendrá persistencia por estudiante y pruebas de su flujo en pantallas de escritorio y celular.
