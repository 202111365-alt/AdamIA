# Progreso funcional de AdamIA

La etapa activa es el desarrollo en Visual Studio Code con inferencia local y Supabase alojado para Auth y datos. La publicación de la interfaz está aplazada. Las secciones de Cloudflare, Vercel y QR se conservan para retomarlas al publicar.

La [guía del asistente](ASISTENTE-IA.md) documenta los modelos evaluados, los permisos sobre datos privados y los pasos de activación en Supabase.

La [matriz de auditoría funcional](AUDITORIA-FUNCIONAL.md) contiene los resultados del 3 de diciembre de 2026 y distingue Supabase alojado, PostgreSQL local y Playwright.

## Publicación HTTPS y QR

El inicio de sesión por correo institucional y OTP, el SMTP de Resend y las diez tablas con RLS están confirmados en Supabase. AdamIA ofrece OTP y QR. La aplicación usa los datos y preferencias guardados en Supabase para cada cuenta.

### Publicar en Cloudflare Pages

[Cloudflare Pages Free](https://developers.cloudflare.com/pages/platform/limits/) es la opción recomendada para esta app estudiantil. El frontend es estático y Supabase sigue gestionando la autenticación y los datos. [Vercel Hobby](https://vercel.com/docs/plans/hobby) también es compatible para proyectos personales de uso no comercial.

1. En [Cloudflare → Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), crea un proyecto **Pages** y elige **Connect to Git**. Autoriza el repositorio `202111365-alt/AdamIA` y selecciona `feature/adamia-funcional` como rama de producción de este sitio. [Conectar Pages con GitHub](https://developers.cloudflare.com/pages/configuration/git-integration/).
2. Selecciona **React (Vite)**, usa `npm run build` como comando y `dist` como carpeta de salida. Deja la raíz en el directorio superior del repositorio. Agrega estas variables de compilación:
   - `NODE_VERSION=24`
   - `VITE_SUPABASE_URL=https://ifsckqkuejbgtrjscugh.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` con la clave publicable del proyecto
3. Publica y copia el origen `https://<tu-proyecto>.pages.dev` que te muestre Cloudflare. La navegación directa a `/auth/qr` usa el comportamiento de página única de Pages. [Rutas SPA](https://developers.cloudflare.com/pages/configuration/serving-pages/#single-page-application-spa-rendering).

### Activar el QR en Supabase

1. Si las primeras cuatro migraciones ya se aplicaron, ejecuta **únicamente** [la quinta migración](../supabase/migrations/20261203000500_adam_qr_identificador.sql) en el [SQL Editor del proyecto](https://supabase.com/dashboard/project/ifsckqkuejbgtrjscugh/sql/new), si sigue pendiente. Para comprobarla, ejecuta `select to_regprocedure('public.adam_qr_start(text,text)') is not null as qr_actualizado;`. Aplicar SQL desde el panel requiere conciliar el historial antes de usar `db push` en el futuro. [Historial de migraciones](https://supabase.com/docs/guides/deployment/database-migrations).
2. En [Edge Functions → Secrets](https://supabase.com/dashboard/project/ifsckqkuejbgtrjscugh/functions/secrets), establece `ADAM_APP_ORIGIN` con el origen `https://<tu-proyecto>.pages.dev`, sin barra final. La función admite una lista de orígenes exactos separada por comas si también necesitas pruebas locales.
3. Desde el repositorio, con [Supabase CLI autenticada](https://supabase.com/docs/guides/functions/deploy), despliega la función. En la CLI 3.x:

   ```sh
   supabase functions deploy adam-qr --remote=ifsckqkuejbgtrjscugh --no-verify-jwt --use-api
   ```

   En CLI 2.x, usa `--project-ref ifsckqkuejbgtrjscugh` en lugar de `--remote=ifsckqkuejbgtrjscugh`. El canje comprueba una prueba privada de 256 bits propia del navegador de escritorio. La aprobación exige una sesión URP y el código de seis dígitos.
4. Abre el sitio publicado en ambos dispositivos. En el celular, entra con OTP. En la computadora, elige **Ingresar con QR**, escanea con el celular y confirma allí el código mostrado en la computadora. El QR caduca tras tres minutos y admite un solo canje. Comprueba que aparecen el mismo apodo, curso y preferencias. Una segunda cuenta URP debe mostrar únicamente sus propios datos.

El sitio publicado obtiene su origen HTTPS automáticamente. `VITE_ADAM_PUBLIC_ORIGIN` solo se necesita para un escritorio en localhost que deba generar enlaces para un sitio HTTPS ya publicado.

### Instalar AdamIA

- **Android:** en Chrome, usa **Instalar aplicación** en **Configuración → Instalar AdamIA** o en el menú del navegador.
- **iPhone o iPad:** en Safari, toca **Compartir → Añadir a la pantalla de inicio** y activa **Abrir como app web** si Safari muestra esa opción. [Añadir un sitio en iOS](https://support.apple.com/guide/iphone/iph42ab2f3a7/ios).
- Una ventana instalada puede pedir OTP la primera vez que la abras. Los datos vuelven a cargarse desde Supabase. El service worker solo guarda una página pública de aviso para cuando se pierde la conexión.

## Desarrollo y verificación

- Rama de desarrollo `feature/adamia-funcional`. El diseño base fue publicado en `frontend/adamia-interacciones` con el commit `d1c1b14`.
- Las tareas y sus eventos sincronizados, las notas ponderadas, los recordatorios y el historial mantienen las políticas de acceso por usuario. El asistente conserva el historial aunque el proveedor de IA esté desactivado.
- `npm test` verifica dominios, calificaciones, el manifiesto, la separación de datos entre cuentas, la caducidad del QR y el rechazo de reutilización en PostgreSQL con PGlite.
- `npm run build` verifica TypeScript y genera el sitio en `dist`.
- `tests/playwright.mjs` prueba OTP y QR con Supabase interceptado, persistencia del apodo y datos académicos, diez rutas en 1440, 768, 390 y 320 px, el flujo de instalación y la página sin conexión. Usa una compilación con `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_playwright_fixture` y `VITE_ADAM_PUBLIC_ORIGIN=https://adamia-browser.example`, servida con `npm run preview -- --host 127.0.0.1 --port 5195`. La prueba usa cuentas y datos aislados.
- Las respuestas de `adam-chat` requieren configurar el proveedor de IA mediante secretos de servidor.

## Integración y memoria de estudio

- La fusión `09465c6` preserva ambos historiales. Los tres commits paralelos terminaban en árboles idénticos antes del avance local del asistente, que se conservó al resolver los siete conflictos.
- El asistente guarda una nota editable por estudiante. Su uso se autoriza por consulta, de forma independiente del historial de otros chats. Las consultas académicas iniciadas desde un curso usan sus evaluaciones, entregas y exámenes.
- Las migraciones pendientes ya se aplicaron y la prueba SQL alojada confirmó el aislamiento de la memoria y del curso. La etapa local usa el esquema actual. El despliegue anterior de `adam-chat` queda reservado para una futura publicación.

## Etapas de desarrollo

1. Validación local completada con dos sesiones sintéticas reales en Supabase, inferencia local, memoria por estudiante, contexto académico, PDF e imagen. Las respuestas se guardaron en el historial de prueba y las cuentas temporales se eliminaron. [Guía de desarrollo](ASISTENTE-IA.md#desarrollo-local-con-supabase-alojado)
2. Desarrollar de forma progresiva modo examen, calculadora con fórmulas personalizables, planificador inteligente, biblioteca de documentos por curso, Pomodoro y análisis de riesgo. Cada función tendrá persistencia por estudiante y pruebas de su flujo en pantallas de escritorio y celular.
