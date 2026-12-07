# Asistente de AdamIA

## Enrutamiento de GPT-OSS y publicación en Vercel

El selector funciona en el servidor sin gastar una consulta en clasificar. GPT-OSS 20B atiende solicitudes breves. GPT-OSS 120B es el candidato para matemáticas, programación, varias acciones y análisis de documentos. Los modelos tienen presupuestos separados de 1400 y 3200 tokens de salida. Ante una cuota agotada o un fallo recuperable, AdamIA puede pasar al proveedor base configurado si todavía no mostró texto. El modelo base sigue siendo el local en desarrollo.

Si el proveedor base de `adam-chat` está configurado como Gemini, el asistente estudiantil lo intenta primero mediante el adaptador que comparte con el docente. Si Gemini falla de forma recuperable, puede usar un proveedor alternativo ya configurado y autorizado para los datos de la consulta. La traza identifica el modelo de la respuesta completada cuando el esquema de consentimiento admite la traza pública.

Core consulta datos autorizados para responder sobre notas, metas, riesgo, agenda y recomendaciones docentes. Puede hacerlo sin un proveedor generativo. Las preguntas abiertas de tutoría van al modelo y las propuestas de cambio se confirman por separado. La entrega por SSE conserva solo la salida completa y validada. Cada respuesta se guarda una sola vez en el hilo. Los recuerdos autorizados se recuperan por relevancia. Se examinan hasta 20 páginas de texto por PDF, se seleccionan pasajes relevantes y se conservan sus números de página. Cada consulta conserva el límite de 12 000 caracteres de extractos en total.

El análisis de datos del alumno puede calcular notas y metas y listar próximos exámenes y tareas pendientes usando los registros visibles en su portal. Funciona aunque la IA generativa esté desconectada y muestra sus respuestas durante la sesión. El asistente docente también puede volver al análisis del padrón cuando una consulta compatible falla en el proveedor.

Desde Vite, `VITE_ADAM_AI_ENABLED=true` y `VITE_ADAM_AI_LOCAL=false` conectan el chat estudiantil con `adam-chat` alojada mediante el proxy de desarrollo. El proxy usa el origen publicado aprobado en Supabase. Configura `VITE_ADAM_PUBLIC_ORIGIN` si ese origen cambia. Con `VITE_ADAM_TEACHER_AI_LOCAL=false`, el portal docente sigue llamando directamente a `adam-teacher-chat`. Vercel llama a ambas funciones alojadas.

La configuración común de Gemini reside en los secretos `ADAM_AI_PROVIDER`, `ADAM_AI_MODEL` y `ADAM_AI_API_KEY` de Supabase. La función docente puede usar valores específicos con prefijo `ADAM_TEACHER_AI_`. Cada función conserva su propia autorización y el alcance de los datos que puede consultar. `VITE_ADAM_AI_LOCAL=true` queda reservado para probar el backend de desarrollo del estudiante.

El sitio publicado `https://adamia.vercel.app` tiene acceso a ambas funciones. En la comprobación del 6 de diciembre, `http://127.0.0.1:5173` recibió un 403 de la función alojada. Para ese origen se verificó el servidor local de Deno. El planificador puede preparar propuestas con reglas cuando el alumno autoriza el contexto académico. La migración del planificador `20261204000300` figura en el historial alojado como `20261204184102`. [Resultados de verificación](ARQUITECTURA-MULTIAGENTE.md#evidencia-del-6-de-diciembre-de-2026)

| Proveedor | Uso previsto sin contratar un plan | Privacidad documentada |
| --- | --- | --- |
| **GroqCloud** | Primera opción para ambos tamaños. La tabla Free indica 30 solicitudes/min, 1000/día, 8000 tokens/min y 200 000/día para cada modelo. Verifica los límites reales de la organización. | La inferencia estándar no suele almacenarse. Groq puede registrar entradas y salidas para fiabilidad o abuso hasta 30 días, con posibles obligaciones legales. Revisa y configura los controles de datos antes de enviar información académica. [Cuotas](https://console.groq.com/docs/rate-limits) · [Datos](https://console.groq.com/docs/your-data) |
| **Cloudflare Workers AI** | Alternativa para 20B y 120B. Workers Free incluye 10 000 neuronas diarias y bloquea el exceso. | La inferencia estándar sin estado tiene retención cero y el contenido no se usa para entrenamiento. Hay excepciones legales y de seguridad. Batch, almacenamiento y registros o caché de AI Gateway tienen sus propias condiciones. [Cuotas](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Datos](https://developers.cloudflare.com/workers-ai/platform/data-usage/) |

### Configuración del sitio publicado

1. `vercel.json` configura la redirección para las rutas de la SPA y la caché del manifiesto y del service worker. El proyecto usa `npm run build` y `dist`. Las variables públicas son `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y `VITE_ADAM_AI_ENABLED=true`. La compilación de producción excluye el transporte que redirige a localhost. [Vite en Vercel](https://vercel.com/docs/frameworks/frontend/vite)
2. El backend seguirá en la función `adam-chat` de Supabase. Para usar solo inferencia alojada deja sin proveedor base local y configura `ADAM_AI_ROUTE_PROVIDER=groq` con `ADAM_AI_GROQ_API_KEY`. Para Cloudflare usa `ADAM_AI_ROUTE_PROVIDER=cloudflare`, `ADAM_AI_CLOUDFLARE_ACCOUNT_ID` y `ADAM_AI_CLOUDFLARE_API_TOKEN`. Guarda estas credenciales como secretos de la función y verifica que la cuenta permanezca gratuita. [Claves GroqCloud](https://console.groq.com/keys) · [Tokens Cloudflare](https://dash.cloudflare.com/profile/api-tokens) · [Secretos de funciones Supabase](https://supabase.com/docs/guides/functions/secrets)
3. Conserva `https://adamia.vercel.app` en `ADAM_APP_ORIGIN` y las rutas autorizadas en Supabase Auth. `ADAM_AI_CORE_ACTIONS=true` habilita el planificador alojado. El backend exige un JWT institucional y respeta el acceso por cuenta. [Autenticación de funciones](https://supabase.com/docs/guides/functions/auth-headers) · [Redirecciones de Auth](https://supabase.com/docs/guides/auth/redirect-urls)
4. Para respuestas abiertas con información real del alumno, comprueba primero los controles del proveedor y configura `ADAM_AI_PRIVATE_INPUT=true`. Groq y Cloudflare requieren también `ADAM_AI_CLOUD_PRIVATE_INPUT=true`. En **Configuración → Privacidad del asistente**, cada estudiante marca y guarda los permisos que desea conceder. El consentimiento de contexto académico, memoria y conversaciones anteriores se aplica por separado. La migración de consentimiento explícito requiere guardar las opciones para dar efecto a preferencias previas creadas automáticamente.
5. GPT-OSS recibe texto. Para imágenes en el despliegue configura un proveedor visual aprobado mediante `ADAM_AI_VISION_PROVIDER`, `ADAM_AI_VISION_MODEL` y `ADAM_AI_VISION_API_KEY`; un endpoint compatible también requiere `ADAM_AI_VISION_BASE_URL` HTTPS. AdamIA combina la evidencia visual con el modelo de texto. Las claves de proveedor quedan en Supabase y el sitio futuro no requiere la computadora del estudiante.

### Verificación del entorno alojado antes de publicar

La consulta de solo lectura del 6 de diciembre de 2026 encontró `adam-chat` v19 y `adam-teacher-chat` v17 activos. El GET público del asistente estudiantil informó `available=true`, `presentation=true` y `privateInput=false`. La base alojada todavía carece de `adam_preferences.chat_consent` y de `adam_begin_chat`. Las capacidades anunciadas no confirman que un modelo haya completado una inferencia.

El esquema alojado permite conversar y hacer consultas académicas con los tres permisos existentes, desactivados por defecto. `adam-chat` usa `adam_claim_ai`, `adam_finish_chat` y `adam_finish_agent_chat` para reservar, guardar y conservar las trazas académicas. Solo el estudiante puede activar esos permisos en su configuración. El modo presentación mantiene los registros académicos, los adjuntos y la memoria entre conversaciones fuera del proveedor. La tutoría general puede reutilizar hasta seis turnos del mismo hilo, filtrados por su marca de privacidad y su contenido.

Para publicar esta corrección basta el despliegue autorizado de `adam-chat`. Las consultas académicas y el planificador se ejecutan con las reglas del servidor y los permisos del estudiante. El plan se muestra en el chat y se puede convertir en una propuesta de calendario cuando `ADAM_AI_CORE_ACTIONS` está habilitada. La migración de consentimiento sigue disponible para entornos que requieran el registro explícito adicional y las reservas con identificador de reintento.

La verificación de solo lectura encontró 109 fichas sintéticas. Hay 70 enlazadas a cinco cursos compartidos y 39 sin enlace a curso compartido, incluidas 19 cuyo nombre coincide con dos cursos actuales. Se comprobaron las 26 calificaciones y las 65 alertas frente a las reglas vigentes, sin notas incoherentes, alertas huérfanas ni discrepancias de riesgo. Los registros sin enlace quedan fuera del padrón activo cuando existen cursos compartidos. Cualquier reasignación de esos registros requiere revisar su matrícula.

### Orden de publicación para autorizar

#### 1. Preparar Git y el correo

En la raíz del repositorio, confirma que la rama es `main`, que la comparación con GitHub da `0 0` y que el índice no tiene conflictos. Si llegaron commits nuevos, intégralos y vuelve a verificar antes de empaquetar. Revisa también si un push a `main` dispara producción en Vercel. El push va al final del procedimiento. [Integración de GitHub y Vercel](https://vercel.com/docs/git/vercel-for-github)

```powershell
git fetch --no-tags origin main
git status --short --branch
git rev-list --left-right --count main...origin/main
git ls-files -u
git diff --check HEAD
git add -u -- docs src supabase tests
git add -- supabase/functions/adam-chat/academic-query.ts supabase/migrations/20261206213906_adam_explicit_chat_consent.sql tests/student-chat-edge.ts tests/student-conversation.test.mjs tests/release-migration.test.mjs
git diff --cached --check
git diff --cached --stat
git commit -m "Integra el acceso institucional y el asistente academico de AdamIA"
```

En Supabase Auth, conserva habilitado **Email** y verifica **Authentication → SMTP Settings** con el remitente y servidor autorizados. El SMTP predeterminado de Supabase restringe los destinatarios a miembros del equipo del proyecto. En **Authentication → Email Templates → Reset password**, usa el asunto **Recupera tu contraseña de AdamIA** y este contenido. Introduce el código en `/recuperar` o `/docente/recuperar`. La plantilla del OTP de inicio de sesión es independiente. [SMTP de Supabase](https://supabase.com/docs/guides/auth/auth-smtp) · [Plantillas de correo](https://supabase.com/docs/guides/auth/auth-email-templates)

```html
<p>Tu código para recuperar la contraseña de AdamIA es <strong>{{ .Token }}</strong>.</p>
<p>Introduce el código en la pantalla de recuperación que abriste en AdamIA.</p>
```

#### 2. Aplicar solo la migración de consentimiento

Confirma el respaldo institucional y el destino de cada comando. El historial del proyecto aloja varias versiones antiguas con identificadores distintos. Ejecuta solo la [migración pendiente](../supabase/migrations/20261206213906_adam_explicit_chat_consent.sql) y registra su versión después de verificarla. La migración histórica `20261206210000` activaba permisos por defecto y queda sustituida para esta publicación. Evita un `db push` general mientras existan diferencias históricas. [Consulta SQL](https://supabase.com/docs/reference/cli/supabase-db-query) · [Historial de migraciones](https://supabase.com/docs/reference/cli/supabase-migration-repair)

```powershell
$proyecto = 'ifsckqkuejbgtrjscugh'
$migracion = 'supabase/migrations/20261206213906_adam_explicit_chat_consent.sql'
supabase migration list --remote=$proyecto
$integridad = @'
with registros as (
  select 'fichas' tipo, t.id, to_jsonb(t) fila from public.adam_teacher_records t
  union all select 'cursos', t.id, to_jsonb(t) from public.adam_classes t
  union all select 'notas', t.id, to_jsonb(t) from public.adam_grades t
  union all select 'alertas', t.id, to_jsonb(t) from public.adam_teacher_alerts t
)
select tipo, count(*) filas, md5(string_agg(md5(fila::text),'|' order by id)) huella
from registros group by tipo order by tipo;
'@
$antes = supabase db query --remote=$proyecto --read-only --output json $integridad
if ($LASTEXITCODE -ne 0) { throw 'No se pudo guardar la verificación previa.' }
supabase db query --remote=$proyecto --file $migracion
if ($LASTEXITCODE -ne 0) { throw 'Revisa el estado de la base antes de continuar.' }
$despues = supabase db query --remote=$proyecto --read-only --output json $integridad
if ($LASTEXITCODE -ne 0 -or ($antes -join "`n") -cne ($despues -join "`n")) {
  throw 'Comprueba las huellas y cualquier cambio concurrente antes de continuar.'
}
supabase db query --remote=$proyecto --read-only "select to_regprocedure('public.adam_begin_chat(uuid,uuid,boolean)') is not null as reserva, to_regprocedure('public.adam_save_chat(uuid,uuid,uuid,text,boolean,jsonb,jsonb)') is not null as historial, to_regprocedure('public.adam_release_chat(uuid,uuid,uuid)') is not null as reintento, exists(select 1 from information_schema.columns where table_schema='public' and table_name='adam_preferences' and column_name='chat_consent') as consentimiento;"
```

Confirma que las cuatro columnas devuelven `true` y recién entonces registra la migración. Si el SQL ya quedó aplicado y falla el registro, verifica los objetos y reintenta solo el registro.

```powershell
supabase migration repair 20261206213906 --status applied --remote=$proyecto
supabase migration list --remote=$proyecto
```

#### 3. Desplegar funciones y validar Gemini

Conserva los orígenes autorizados existentes e incluye `https://adamia.vercel.app` en `ADAM_APP_ORIGIN`. Los orígenes adicionales del docente van en `ADAM_TEACHER_APP_ORIGIN`. Para la primera prueba usa modo presentación y datos sintéticos. La configuración siguiente conserva el valor de verificación en el gateway de cada función. El chat estudiantil valida el JWT de cada POST en el controlador. [Despliegue de Edge Functions](https://supabase.com/docs/guides/functions/deploy)

```powershell
supabase secrets set --remote=$proyecto ADAM_AI_PRESENTATION=true ADAM_AI_PRIVATE_INPUT=false ADAM_TEACHER_AI_PRESENTATION=true ADAM_TEACHER_AI_PRIVATE_INPUT=false
supabase functions deploy adam-chat --remote=$proyecto --use-api --import-map supabase/functions/adam-chat/deno.json --no-verify-jwt
supabase functions deploy adam-teacher-chat --remote=$proyecto --use-api
supabase functions list --remote=$proyecto
```

En **Edge Functions → Secrets**, guarda `ADAM_AI_API_KEY` con la clave aprobada. El docente hereda esta clave salvo que exista `ADAM_TEACHER_AI_API_KEY`. Para comprobar Gemini como único candidato, deja sin configurar `ADAM_AI_ROUTE_PROVIDER` y `ADAM_TEACHER_AI_ROUTE_PROVIDER` durante la prueba. Conserva las credenciales de otros proveedores. `gemini-3.5-flash-lite` es un identificador documentado. Comprueba que tu proyecto tiene acceso y cuota. [Secretos de Edge Functions](https://supabase.com/docs/guides/functions/secrets) · [Modelo Gemini](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)

```powershell
supabase secrets set --remote=$proyecto ADAM_AI_PROVIDER=gemini ADAM_AI_MODEL=gemini-3.5-flash-lite ADAM_AI_CORE_ACTIONS=true ADAM_TEACHER_AI_ENABLED=true ADAM_TEACHER_AI_PROVIDER=gemini ADAM_TEACHER_AI_MODEL=gemini-3.5-flash-lite
```

Envía una pregunta general con un estudiante y otra con un docente autorizado. Comprueba que haya una respuesta completa y que el chat estudiantil muestre el modelo y conserve el mensaje al recargar. Para probar el contexto, usa una cuenta y una evaluación sintéticas, guarda **Usar mi contexto académico** y pide «Explícame cómo practicar el tema de mi última evaluación en el curso de prueba». Comprueba que cita la evaluación registrada y que la traza identifica a Gemini. Las consultas de notas siguen siendo deterministas.

Habilita el contexto privado solo después de aprobar el tratamiento institucional y la facturación de la cuenta que procesa los datos. Google reserva la cuota gratuita para datos que puedan tratarse según sus condiciones de servicios no pagados. Una prueba general sintética puede hacerse con esa cuota. [Condiciones de uso de datos de Gemini](https://aistudio.google.com/docs/terms#unpaid-services)

```powershell
supabase secrets set --remote=$proyecto ADAM_AI_PRESENTATION=false ADAM_AI_PRIVATE_INPUT=true
```

Si falla la inferencia o la persistencia, deja activa la consulta académica local al servidor y vuelve a `ADAM_AI_PRESENTATION=true` y `ADAM_AI_PRIVATE_INPUT=false`. Conserva las tablas académicas y la migración.

#### 4. Publicar en Vercel

En el proyecto Vercel existente, configura `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y `VITE_ADAM_AI_ENABLED=true` en **Production**. El comando de compilación es `npm run build` y el directorio de salida es `dist`. Conserva `vercel.json` y las rutas de la aplicación.

```powershell
git fetch --no-tags origin main
git rev-list --left-right --count main...origin/main
git push origin main
```

Antes del push, confirma que el recuento de commits solo contiene el commit local aprobado por delante y cero por detrás. Si la integración de Git despliega automáticamente `main`, utiliza ese despliegue. Para publicación manual, usa el proyecto Vercel ya enlazado y ejecuta estos comandos después del push. [Configuración de Vite en Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Despliegue precompilado](https://vercel.com/docs/cli/deploy)

```powershell
vercel pull --yes --environment=production
vercel build --prod
vercel deploy --prebuilt --prod
```

En la URL publicada, prueba la portada, ambos roles, la recuperación y un hilo sintético. Revisa una calificación del alumno y confirma que una pregunta académica conserva el mensaje y su respuesta al recargar.

### Comparación inicial con problemas universitarios

La prueba usa el ajuste por mínimos cuadrados del examen final de **MIT 18.06** y los ejercicios 2-1(c) y 2-3 de **MIT 6.006**. La pauta exige que el ajuste dé `C=8` y `D=-2` con residuo cero, la recurrencia dé `Θ(n log² n)` y la búsqueda acote desde ambos extremos antes de la búsqueda binaria. [Examen de álgebra](https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/resources/mit18_06s10_final_answers/) · [Soluciones de algoritmos](https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/b06b8a8baf9b15f98947e75bae55b8bf_MIT6_006S20_ps2-solutions.pdf)

Qwen2.5 1.5B local obtuvo **0 de 3** en una sola consulta. Cambió el modelo exponencial, no llegó a la cota correcta y omitió la búsqueda. El ensayo es pequeño y solo orienta la selección. `node --env-file=.env.adam-chat.local tests/benchmark-core.mjs` repite la prueba. Si se configura uno de los proveedores alojados, el script pide confirmar la cuota gratuita con `ADAM_BENCH_FREE_CONFIRMED=true` antes de enviar la misma consulta a los dos tamaños.

Los ensayos de GPT-OSS 20B y 120B en el Playground público de Workers AI terminaron sin una respuesta final puntuable. La demostración de OpenAI pidió iniciar sesión en Hugging Face. La comparación por API espera una clave de una cuenta Free. El código y las pruebas locales funcionan sin esa clave. [Playground de Workers AI](https://playground.ai.cloudflare.com/models) · [Demo de GPT-OSS](https://gpt-oss.com/)

## AdamIA Core

En **Configuración → Privacidad del asistente**, habilita y guarda los permisos que quieras conceder. Por ejemplo, con contexto académico, pide «Crea el curso Cálculo Vectorial y agrega en ese curso la tarea Portafolio para el 20 de diciembre de 2030 con prioridad Alta». AdamIA identifica la acción desde el chat. Revisa y confirma o descarta el lote antes de que cambien tus datos.

Core consulta y gestiona cursos, tareas y su avance, eventos manuales, notas, recordatorios, recursos, sesiones de estudio y recuerdos con título. Los eventos generados por una tarea se actualizan al editar la tarea. El promedio, la meta y las simulaciones se calculan con las notas reales. Las simulaciones solo devuelven una proyección.

El modelo local interpreta la intención y los campos. El backend consulta los permisos guardados, valida los valores y encuentra los registros de la cuenta. PostgreSQL aplica un lote confirmado en una sola transacción y revisa que los registros sigan como estaban al prepararlo. El asistente recarga los datos al confirmar. Se admiten hasta ocho acciones por lote. Si quieres guardar un cambio a partir de un archivo, primero consulta el archivo y luego pide el cambio explícitamente en un turno de texto.

La [migración de Core](../supabase/migrations/20261203223500_adam_core_acciones.sql) está aplicada en el proyecto AdamIA con la versión remota `20261203224231`. Ejecuta `node --env-file=.env.local --env-file=.env.adam-chat.local tests/live-core.mjs` para probar el modelo local y Supabase real con cuentas temporales. `npm test` comprueba los ocho tipos de registro y la reversión de lotes en PostgreSQL local.

La [migración inicial de privacidad](../supabase/migrations/20261203230755_adam_chat_privacidad.sql) tiene la versión remota documentada `20261203231534`. La [migración de consentimiento explícito](../supabase/migrations/20261206213906_adam_explicit_chat_consent.sql) establece permisos desactivados para cuentas nuevas, exige una decisión explícita para las cuentas existentes y vuelve a verificarla al confirmar propuestas. La migración y la función actualizada deben estar en el mismo entorno para probar este flujo.

La prueba contra el backend local envió un DOCX y un XLSX en la misma consulta y el modelo identificó un dato de cada archivo. También se verificaron el permiso persistente, el aislamiento de memoria, el cálculo académico, un PDF y una imagen PNG. Playwright verificó la interfaz a 1440, 768 y 390 px con datos interceptados, incluidos arrastre, retiro de archivos y confirmación.

El ensayo con Qwen2.5 local y Supabase real comprobó la creación conjunta de un curso y una tarea, la confirmación concurrente sin duplicados, la actualización del calendario, el promedio y la memoria privada. El mismo ensayo llamó directamente las herramientas de eventos, notas, recordatorios, recursos, sesiones y simulaciones. Queda pendiente recorrer todas las acciones desde una sesión autenticada en el navegador.

## Desarrollo local con Supabase alojado

El desarrollo local usa Vite para la interfaz, Deno para `adam-chat` y llama.cpp para la inferencia. Supabase conserva Auth, RLS y la persistencia. Esta modalidad permite verificar ambos subagentes con datos sintéticos y un modelo local. El despliegue actual de Vercel usa el modo presentación.

1. En `.env.local`, usa la URL y la clave publicable de tu proyecto, `VITE_ADAM_AI_ENABLED=true` y `VITE_ADAM_AI_LOCAL=true`. Solo el chat se redirige al servidor local durante el desarrollo. Las demás consultas del SDK siguen usando Supabase.
2. Guarda la clave de servidor `sb_secret_…` en `SUPABASE_SECRET_KEY` dentro de `.env.adam-chat.local`, que Git ignora. El backend la usa para reservar intentos y guardar respuestas. La clave publicable de `.env.local` y la sesión del estudiante se usan para leer el contexto con RLS. [Claves del proyecto](https://supabase.com/dashboard/project/ifsckqkuejbgtrjscugh/settings/api-keys)
3. Inicia un modelo compatible con OpenAI en `http://127.0.0.1:11515/v1` y usa su alias en `ADAM_AI_MODEL`. Configura `ADAM_AI_PRIVATE_INPUT=true` para habilitar el consentimiento por consulta. Con un modelo multimodal, usa `ADAM_AI_IMAGES=true`. Si usas un modelo de texto y otro visual, especifica `ADAM_AI_VISION_BASE_URL` y `ADAM_AI_VISION_MODEL`. El backend comprueba la disponibilidad de los alias. Ambos servidores aceptan `ADAM_AI_API_KEY` si configuras autenticación local.
4. Con Deno en el `PATH` de VS Code, ejecuta `npm run dev:assistant` y, en otra terminal, `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`. Abre el [asistente local](http://127.0.0.1:5173/asistente) y entra por OTP. Reinicia el backend después de cambiar su archivo de entorno. [Instalación de Deno](https://docs.deno.com/runtime/getting_started/installation/)

Ejemplo de configuración para modelos separados en `.env.adam-chat.local`.

```dotenv
SUPABASE_SECRET_KEY=
ADAM_AI_BASE_URL=http://127.0.0.1:11515/v1
ADAM_AI_MODEL=qwen-1.5b
ADAM_AI_PRIVATE_INPUT=true
ADAM_AI_IMAGES=false
ADAM_AI_VISION_BASE_URL=http://127.0.0.1:11516/v1
ADAM_AI_VISION_MODEL=smolvlm
ADAM_AI_API_KEY=
```

Para probar el recorrido real con dos cuentas sintéticas, ejecuta `node --env-file=.env.local --env-file=.env.adam-chat.local tests/live-local-assistant.mjs` con el backend y los modelos activos. La prueba crea sesiones en Supabase, comprueba el aislamiento de memoria y del contexto, lee las respuestas persistidas y elimina sus cuentas temporales al terminar. Usa `ADAM_SMOKE_IMAGE` con la ruta de un PNG rojo sintético para incluir visión. `npm test` ejecuta pruebas unitarias y PGlite. Los ensayos anteriores de Playwright con datos interceptados comprobaron la interfaz.

## Funcionalidad

- Las preguntas y las respuestas del modelo se guardan en `adam_messages` y se agrupan en `adam_threads`. El historial permanece por cuenta hasta que el estudiante elimina la conversación. El modelo recibe hasta 10 mensajes anteriores del chat activo. Si el estudiante autoriza memoria adicional, recibe hasta 6 mensajes de otros chats propios y puede continuar un análisis privado anterior.
- En **Configuración → Memoria de estudio**, puedes guardar una nota de hasta 1200 caracteres con tus metas, disponibilidad y preferencias. Para eliminarla, vacía el campo y elige **Eliminar memoria**. El permiso de memoria controla su uso y el de los recuerdos con título. Los cambios de la nota conservan las respuestas anteriores.
- Cursos, notas, entregas y exámenes se consultan con la sesión del estudiante y RLS. Al abrir el asistente desde un curso, se filtran sus notas, entregas y exámenes antes de limitar la cantidad de registros. En consultas generales, la selección usa hasta 14 cursos, 20 tareas pendientes, 15 exámenes y 40 evaluaciones recientes. El cálculo ponderado consulta **todas** las evaluaciones registradas de cada curso seleccionado.
- La fórmula es `nota necesaria = (meta - aporte acumulado) / fracción pendiente`. La meta se puede configurar por curso desde **Calificaciones**. Mientras no haya una meta particular, se usa la preferencia general. Las ponderaciones son las registradas por el estudiante. Los casos con 100 % del peso registrado, meta alcanzada o meta matemáticamente inviable se calculan sin pedir inferencia al modelo.
- El compositor admite hasta cuatro archivos, 3 MiB por archivo y 6 MiB en total. Usa **+** o arrastra los archivos al chat. Las tarjetas muestran el nombre, formato y tamaño. Se pueden quitar antes del envío. El historial conserva los nombres y la respuesta; los originales se procesan en memoria.
- Compatibilidad: DOCX, XLSX, PPTX, PDF, PNG, JPEG, WebP, TXT, CSV, JSON y formatos comunes de código fuente. Excel aporta celdas y valores de fórmulas guardados. PowerPoint aporta texto de diapositivas. Los límites de extracción pueden producir un análisis parcial. Para un PDF escaneado, adjunta la página como imagen si el modelo admite visión. AdamIA lee el código como texto.
- Pendientes: DOC, XLS y PPT antiguos, archivos ZIP genéricos, y acceso de solo lectura a repositorios que el estudiante seleccione y autorice en GitHub. El selector ofrece únicamente los formatos procesables.
- Hay un máximo de 6 intentos por minuto y 30 por 24 horas por estudiante, además de 300 por 24 horas por proyecto. Borrar conversaciones conserva el conteo temporal. El proveedor recibe contexto acotado y un máximo de 950 a 1000 tokens de salida por turno. Los límites del proveedor se aplican por separado.

## Modelos evaluados

| Opción | Coste y privacidad | Uso en AdamIA |
| --- | --- | --- |
| **Qwen2.5 1.5B en llama.cpp** | Sin tarifa por tokens cuando se ejecuta en equipo propio. La capacidad y latencia dependen del equipo. Los datos se mantienen en la infraestructura del operador. | Resolvió el ejercicio, la meta ponderada y el PDF de prueba. En el modo local, separar la nota de estudio permitió que la regresión conservara el martes y los 25 minutos indicados. El caso acotado mide el uso de ese dato guardado. [Qwen](https://qwen.readthedocs.io/en/latest/) · [llama.cpp](https://github.com/ggml-org/llama.cpp) |
| **SmolVLM-500M en llama.cpp** | Modelo Apache 2.0 que se ejecuta en equipo propio. Es ligero y sirve para probar entrada visual. | Identificó correctamente el color de un PNG sintético con el mismo adaptador compatible. La prueba cubre la integración de visión, no mide comprensión de material universitario. [Modelo](https://huggingface.co/ggml-org/SmolVLM-500M-Instruct-GGUF) |
| **Cloudflare Workers AI con Gemma 4 26B** | En Workers Free hay 10 000 neuronas al día y, al agotarlas, se rechazan solicitudes. Cloudflare documenta que no usa las entradas para entrenamiento y que la inferencia estándar tiene retención cero, con las excepciones publicadas. | Integración directa con texto, visión y JSON. La función extrae los PDF por su cuenta. Es la opción alojada preparada para la activación con un token de Workers AI. [Cuota](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Datos](https://developers.cloudflare.com/workers-ai/platform/data-usage/) · [Modelo](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) |
| **Gemini 3.1 Flash-Lite** | El nivel gratuito puede usar el contenido para mejorar productos y sus condiciones excluyen información personal o confidencial. Para Perú, ese nivel se reserva para pruebas con datos inventados. La tarifa estándar publicada del nivel de pago era USD 0,25 por millón de tokens de entrada de texto, imagen o video y USD 1,50 por millón de salida. | El adaptador admite PDF e imágenes en línea. Hace falta una clave de un proyecto autorizado y condiciones de privacidad compatibles. Se requiere aprobación antes de activar facturación. [Precios](https://aistudio.google.com/docs/pricing#gemini-3.1-flash-lite) · [Términos](https://aistudio.google.com/docs/terms#data-use-unpaid) · [PDF](https://aistudio.google.com/docs/document-processing) |
| **GroqCloud con modelo compatible** | Ofrece cuotas por modelo, con controles de retención que deben verificarse en la cuenta. La privacidad efectiva depende de la configuración y la elegibilidad. | Candidato para texto o imágenes con el adaptador compatible. No se habilitó en este proyecto. [Límites](https://console.groq.com/docs/rate-limits) · [Datos](https://console.groq.com/docs/your-data) |

## Referencia para una futura publicación

La Edge Function `adam-chat` publicada en el proyecto `ifsckqkuejbgtrjscugh` corresponde al despliegue anterior. Esta referencia se conserva para la etapa de publicación.

1. En una cuenta **Workers Free**, crea un token restringido a Workers AI para esa cuenta y copia el identificador de la cuenta. [Crear token en Cloudflare](https://dash.cloudflare.com/profile/api-tokens) · [Encontrar el identificador](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/)
2. En **Edge Function Secrets**, guarda `ADAM_AI_PROVIDER=cloudflare`, `ADAM_AI_CLOUDFLARE_ACCOUNT_ID` con el identificador y `ADAM_AI_API_KEY` con el token. Gemma 4 26B es el modelo predeterminado. Establece `ADAM_APP_ORIGIN=http://127.0.0.1:5173` para la prueba local. Si ya hay orígenes configurados, consérvalos y agrega el que falte, separado por una coma. Cuando la cuenta del proveedor esté aprobada para procesar datos académicos, habilita `ADAM_AI_PRIVATE_INPUT=true`. Los permisos del estudiante se administran en Configuración. [Secretos del proyecto AdamIA](https://supabase.com/dashboard/project/ifsckqkuejbgtrjscugh/functions/secrets)
3. Usa `VITE_ADAM_AI_ENABLED=true` y `npm run dev -- --host 127.0.0.1 --port 5173` para abrir [Asistente](http://127.0.0.1:5173/asistente). Entra por OTP. Comprueba una consulta simple, guarda una nota de estudio, recarga y autoriza su uso. Repite con un curso de prueba y adjunta un PDF con texto y un PNG. Para la web publicada, habilita también la variable en su configuración de compilación y añade su origen HTTPS a Supabase.

Para infraestructura propia, usa `ADAM_AI_PROVIDER=compatible`, `ADAM_AI_BASE_URL=https://<servidor>/v1`, `ADAM_AI_MODEL=<modelo>` y la credencial del endpoint. Configura `ADAM_AI_IMAGES=true` cuando el endpoint soporte visión. Para Gemini, sigue la [validación del proveedor alojado](#3-desplegar-funciones-y-validar-gemini).

### Historial de migraciones alojadas

El esquema base `001` a `004` ya existía por aplicación manual. El 3 de diciembre de 2026 se aplicaron [005 QR](../supabase/migrations/20261203000500_adam_qr_identificador.sql), [006 reintento](../supabase/migrations/20261203000600_adam_reintento_ia.sql), [007 contexto y confirmaciones](../supabase/migrations/20261203000700_adam_chat_contexto.sql) y [memoria de estudio](../supabase/migrations/20261203213056_adam_memoria_estudio.sql), en ese orden. El historial remoto registró `20261203214701`, `20261203214707`, `20261203214714` y `20261203214718`, respectivamente. Concilia el historial con las versiones del repositorio antes de usar `supabase db push`. [Historial de migraciones de Supabase](https://supabase.com/docs/guides/deployment/database-migrations)

## Evidencia de desarrollo

- Las pruebas `npm test` ejecutan las migraciones reales en PGlite, verifican que otra cuenta no pueda leer ni confirmar propuestas, que la tarea se cree una sola vez y aparezca en el calendario, y que una propuesta de nota obsoleta no sobrescriba un cambio posterior.
- `tests/model-smoke.mjs` usa el mismo adaptador de inferencia que la Edge Function con modelos reales en localhost. Se usaron conversaciones, escenarios académicos y una imagen inventados para la prueba. Configura `ADAM_SMOKE_URL` y `ADAM_SMOKE_MODEL` para apuntar al binario local. Con `ADAM_SMOKE_IMAGE` en la ruta de un PNG rojo sintético, la prueba ejecuta el modo visual.
- `tests/playwright-chat.mjs` verifica el consentimiento, un PDF seleccionado en el navegador y la confirmación explícita mediante Supabase interceptado. La aceptación y las respuestas de interfaz en ese ensayo son datos de prueba.
- `tests/live-chat.sql` verificó en PostgreSQL alojado que dos identidades institucionales de prueba solo pueden leer su propia memoria y contexto académico. Las notas de prueba de 15 al 40 % y 13 al 20 % dieron una meta restante de 8,5/20 para alcanzar 12. Se revirtieron los registros sintéticos.
- `tests/pdf-inference.ts` extrajo un PDF válido y detectó un PDF sin texto. Con Qwen2.5 1.5B local, el modelo recuperó el nombre del proyecto, el día de entrega y la duración del documento. SmolVLM identificó un PNG rojo. El recorrido completo desde una sesión OTP hasta el proveedor alojado queda pendiente de configurar las credenciales y el origen.
- En el Playground público, Gemma 4 devolvió 8,5/20 y respetó una disponibilidad sintética de 25 minutos el martes. La prueba verificó el modelo con el escenario de ejemplo. La integración por API requiere el token de la cuenta elegida. [Workers AI Playground](https://playground.ai.cloudflare.com/models)
