# Portal docente y riesgo académico

## Probar la interfaz

Con `npm run dev`, abre `/acceso`, selecciona **Soy profesor · Iniciar sesión aquí** y después **Probar portal docente**. También puedes abrir directamente `/docente/demo/acceso`.

- Correo: `profesor.demo@adamia.test`
- Contraseña: `AdamIA-Demo2026!`

Estas credenciales son públicas y solo abren una demostración local con nueve estudiantes ficticios y tres cursos: Estadística y Probabilidades, Matemática 1 y Arquitectura y Evolución de Software. No crean sesiones de Supabase ni conceden acceso docente real. La sesión de demostración se guarda en `sessionStorage`; el padrón y los seguimientos de prueba, en `localStorage`, separados de los datos reales. Los catálogos anteriores se actualizan sin borrar sus seguimientos. Se retiraron los avisos de demostración de la franja superior y del pie de la barra lateral; la cuenta sigue identificada como demostración local en su perfil.

Recorrido sugerido:

1. Abre **Mis cursos** y selecciona un curso para ver sus estudiantes. Dentro de él puedes buscar alumnos, filtrar por riesgo, registrar estudiantes y abrir sus fichas. Las pestañas **Alertas del curso** y **Seguimiento** muestran únicamente los casos y las intervenciones de ese curso. También puedes revisar las alertas generales desde el menú principal.
2. Registra un comentario, una acción de apoyo y una fecha de revisión. Guarda el caso como **En seguimiento**.
3. Comprueba que aparece en el historial y en **Seguimiento**.
4. En la ficha, actualiza la nota y la asistencia. Si dejan de existir señales, el caso se resuelve automáticamente y conserva los comentarios.
5. Cambia los parámetros y verifica que se recalculan las alertas. Filtra por curso y busca estudiantes en el padrón.

El selector **Claro / Oscuro** de la barra superior cambia la apariencia del portal docente. El modo claro usa blancos y grises con acentos verdes; la preferencia se conserva en este navegador, independientemente del aspecto del espacio del estudiante. Las direcciones antiguas de estudiantes redirigen a la organización por cursos.

## Asistente IA docente

La sección **Asistente IA** en `/docente/asistente` (o `/docente/demo/asistente` en la demostración) permite:

- Priorizar estudiantes usando las notas, faltas y tardanzas registradas y explicar las señales.
- Comparar cursos por proporción de estudiantes con indicadores y promedio registrado, sin juzgar la calidad del docente.
- Proponer planes de apoyo y redactar mensajes empáticos para un estudiante seleccionado.
- Consultar intervenciones pendientes y próximas revisiones.
- Abrir las fichas relacionadas y copiar las respuestas para revisarlas antes de usarlas.

El asistente tiene dos modos, identificados explícitamente en cada respuesta:

1. **Análisis de datos**: funciona en el navegador con reglas y plantillas, sin un modelo generativo ni llamadas a proveedores. Está disponible en la demo y en el portal real. Admite las consultas de apoyo descritas y pide aclaraciones cuando no identifica una persona. No se presenta como una respuesta generada por IA.
2. **IA generativa**: usa la función independiente `adam-teacher-chat`, que verifica la sesión institucional y el rol docente, relee el padrón autorizado mediante RLS y reutiliza los adaptadores del proveedor existente. No modifica AdamIA Core ni el asistente del estudiante. Requiere activación del servidor y un permiso explícito en la interfaz antes de compartir el contexto con el proveedor.

El selector de curso y estudiante delimita el contexto. Una consulta que identifica de forma inequívoca un curso completo también puede enfocar el análisis de sus estudiantes. La prioridad no equivale a un diagnóstico, y el sistema no afirma una mejora o empeoramiento de notas porque el padrón actual no contiene una serie histórica. Las respuestas y los mensajes son propuestas: no se envían comunicaciones ni se cambian calificaciones o seguimientos automáticamente.

La conversación permanece en la memoria de la página mientras se navega por el portal; se borra al recargar o cerrar sesión. No se almacena en las conversaciones personales del estudiante. Las respuestas anteriores conservan la etiqueta del contexto utilizado. La demo solo usa el modo de análisis de datos con estudiantes ficticios.

### Activar la IA generativa docente

Estos pasos son de preparación para el responsable de Supabase; no se han desplegado cambios en el proyecto alojado ni contratado proveedores.

1. Aplicar las migraciones pendientes, incluyendo `20261204000200_adam_docente_ia_limites.sql`. Solo añade metadatos de consumo y una función de cuota; no almacena las consultas.
2. Configurar en el servidor el proveedor de IA ya autorizado mediante las variables `ADAM_AI_*` existentes. También pueden usarse sus equivalentes `ADAM_TEACHER_AI_*` para una configuración independiente. No se agrega ni se contrata un proveedor por defecto.
3. Configurar `ADAM_TEACHER_AI_ENABLED=true` y, después de revisar la autorización para procesar los datos docentes con ese proveedor, `ADAM_TEACHER_AI_PRIVATE_INPUT=true`. Para los modelos alojados enrutados, sigue aplicándose además `ADAM_AI_CLOUD_PRIVATE_INPUT` (o su equivalente docente). Configurar `ADAM_APP_ORIGIN` con los orígenes exactos de la interfaz.
4. Desplegar la función `supabase/functions/adam-teacher-chat` con el procedimiento de Edge Functions del proyecto. No necesita una clave de servicio para leer el padrón: usa la clave pública y el JWT del profesor con RLS.
5. Entrar como docente autorizado y comprobar la opción **IA generativa**. Seleccionar un contexto y activar el permiso de datos antes de enviar una consulta.

Para desarrollo local con Deno ya instalado, se incluye un servidor separado en el puerto 54324. Se puede ejecutar con:

```powershell
deno run --node-modules-dir=none --env-file=.env.local --env-file=.env.adam-chat.local --allow-env --allow-net supabase/functions/adam-teacher-chat/local.ts
```

Las variables del proveedor y las dos banderas de autorización docente deben estar en el archivo privado de servidor `.env.adam-chat.local`. En `.env.local`, usar `VITE_ADAM_TEACHER_AI_LOCAL=true` y reiniciar Vite. El servidor solo escucha en `127.0.0.1` y permite los frontends locales de los puertos 5173 y 5174. No hace falta instalar o cambiar el servidor del asistente estudiantil.

El límite es de 6 solicitudes por minuto y 100 en 24 horas por profesor, contando también intentos fallidos después de reservar la consulta. Si faltan la migración, el proveedor o sus permisos, la IA rechaza la generación y ofrece el análisis de datos. Ese modo de análisis no consume cuota del proveedor.

El contexto generativo omite correos y datos privados del espacio personal del estudiante. Incluye hasta 30 registros priorizados o mencionados, resúmenes de cursos y hasta 12 intervenciones, con indicación de registros omitidos. Los comentarios del profesor forman parte del contexto autorizado. Las claves y credenciales del proveedor solo pertenecen al servidor.

## Las cuatro fases

| Fase | Comportamiento |
| --- | --- |
| Datos | El profesor registra nombre, correo institucional, curso y sección, nota actual, clases dictadas, faltas y tardanzas. Un estudiante puede tener un registro por curso y docente. |
| Análisis | Nota menor al mínimo, porcentaje de faltas mayor o igual al umbral y tardanzas mayores o iguales al límite. Una señal produce riesgo medio; dos o más, riesgo alto. Sin señales se muestra «Sin indicadores». Una nota vacía se considera no evaluada. |
| Alerta | PostgreSQL crea o actualiza un caso por registro. El profesor ve motivos, nivel y estado en la bandeja del portal. Se actualiza al guardar, al volver a la ventana, cada 30 segundos o al pulsar Actualizar. |
| Seguimiento | El docente registra observación, acción de apoyo, próxima revisión opcional y estado. Se conservan las intervenciones y se actualiza el estado en una transacción. |

Los valores iniciales son **11/20**, **30 % de faltas** y **3 tardanzas**. Son valores de partida editables, no una afirmación sobre el reglamento oficial. Cada clase se cuenta como asistencia puntual, falta o tardanza; faltas + tardanzas no pueden superar las clases dictadas.

Cambiar los motivos o el nivel de riesgo reabre el caso como pendiente. Si la nota cambia pero mantiene las mismas señales, se conserva el seguimiento. El docente puede cerrar un caso aun si persisten indicadores; la ficha lo indica y el panorama sigue mostrando el riesgo académico. El caso se resuelve automáticamente cuando desaparecen todas las señales.

## Activar los datos reales en Supabase

El código y la migración están preparados; la demostración no aplica cambios al proyecto alojado.

1. El responsable de la base de datos debe aplicar las migraciones pendientes en orden, incluida `supabase/migrations/20261204000100_adam_portal_docente.sql`, usando el flujo habitual del proyecto.
2. El profesor debe iniciar sesión con su correo institucional verificado mediante el OTP existente. La configuración de envío de correo queda a cargo del trabajo independiente de autenticación.
3. Un administrador debe autorizar ese usuario desde el SQL Editor. Sustituir el correo del ejemplo por el del profesor autorizado:

```sql
insert into public.adam_teachers (user_id)
select id
from auth.users
where lower(email) = 'docente.autorizado@urp.edu.pe'
  and email_confirmed_at is not null
on conflict (user_id) do nothing;
```

4. El profesor entra por `/docente/acceso` y registra el padrón de sus cursos. Si el rol no está autorizado, se muestra **Acceso docente pendiente**.

No incluir claves secretas en el frontend. La tabla de autorización no admite escrituras de `anon` ni `authenticated`. Para revocar el acceso sin borrar los registros, se debe gestionar una suspensión de la cuenta desde Supabase Auth; eliminar una fila de `adam_teachers` elimina en cascada sus registros docentes, por lo que esa operación no debe usarse como suspensión temporal.

## Permisos y límites de esta entrega

Las tablas nuevas son `adam_teachers`, `adam_teacher_rules`, `adam_teacher_records`, `adam_teacher_alerts` y `adam_teacher_followups`. Todas tienen RLS. Cada profesor administra únicamente su propio padrón. Una cuenta institucional verificada no recibe automáticamente el rol docente.

Los estudiantes no pueden asignarse el rol, editar registros docentes ni escribir alertas o seguimientos. Las alertas se calculan mediante disparadores de PostgreSQL y el seguimiento pasa por una función que verifica al profesor y el caso. No se cambia ninguna política de las tablas personales existentes. Los profesores no obtienen acceso a conversaciones, recuerdos, notas privadas o archivos personales del estudiante.

Esta entrega usa **datos académicos registrados por el profesor**. No importa automáticamente las notas personales que un estudiante añade a su asistente, no integra el sistema oficial de la universidad y no publica recomendaciones en la vista del estudiante. Las notificaciones son internas al portal, sin envío de correo al docente. La conexión con AdamIA Core y las demás funciones existentes se conserva sin cambios.

## Validación

`npm run build` comprueba TypeScript y genera la aplicación. `npm test` incluye pruebas de límites de riesgo, ciclo del caso, migraciones PostgreSQL, autorización docente, bloqueo de cuentas sin verificar, aislamiento entre profesores y estudiantes, seguimiento atómico y protección de los datos personales existentes.

La comprobación local en Chrome verificó acceso con las credenciales de demostración, navegación a alertas, guardado del plan de apoyo y resolución automática al corregir nota y asistencia, conservando el historial. No se han probado sesiones docentes ni datos reales contra el Supabase alojado.
