# Portal docente y riesgo académico

## Acceder a los portales

La [guía de integración](INTEGRACION-ACADEMICA.md) describe la consulta de cursos, calificaciones y publicaciones en los dos portales.

Desde la página inicial, **Soy estudiante** abre `/acceso` y **Soy docente** abre `/docente/acceso`. Ambos usan correo institucional y contraseña de Supabase Auth, con el ingreso por código como opción secundaria. La sesión confirmada consulta su propia fila de `adam_teachers` para verificar el acceso docente. Para gestionar una contraseña, abre **Configuración → Cuenta y contraseña** o el avatar del portal docente.

**¿Olvidaste tu contraseña?** solicita la recuperación nativa de Supabase Auth. En **Authentication → Email Templates → Reset password**, incluye `{{ .Token }}` e indica que se introduzca en la pantalla de recuperación de AdamIA. La plantilla de inicio de sesión por código es independiente. Comprueba desde ambos portales que llega el correo, que un código inválido se rechaza y que la contraseña nueva permite volver a entrar. [Recuperación con Supabase Auth](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail) · [Plantillas de correo](https://supabase.com/docs/guides/auth/auth-email-templates)

Para la demostración, usa un docente institucional confirmado y autorizado en `adam_teachers`. Los registros sintéticos del padrón se guardan en Supabase y siguen el mismo flujo que los demás alumnos. Si se necesita entrar como un alumno sintético, asigna el curso a una identidad de prueba confirmada en Supabase Auth. La ruta histórica `/docente/demo` redirige al portal protegido.

En **Mis cursos → Registrar estudiante**, el docente registra el correo institucional, el curso y la sección. El curso aparece en la cuenta que verifica ese correo, incluso si se registra después. Los cambios de nombre de curso y de nota se guardan en la misma transacción que el padrón. La vista del alumno se actualiza mediante Supabase Realtime y vuelve a consultar los datos cada 30 segundos o al volver a la ventana. La nota del padrón se muestra como nota actual sobre 20. Si el docente la deja vacía, la interfaz la muestra como pendiente de registro.

El alumno consulta sus cursos, notas y evolución académica, y puede marcar favoritos. La base de datos bloquea las escrituras del alumno y del asistente sobre las asignaciones y notas. Después de la migración, la vista muestra las asignaciones del padrón. Las filas anteriores de cursos y notas personales se conservan en la base de datos junto con sus relaciones con tareas y recursos.

Recorrido sugerido:

1. Abre **Mis cursos** y selecciona un curso para ver sus estudiantes. Dentro de él puedes buscar alumnos, filtrar por riesgo, registrar estudiantes y abrir sus fichas. Las pestañas **Alertas del curso** y **Seguimiento** muestran únicamente los casos y las intervenciones de ese curso. También puedes revisar las alertas generales desde el menú principal.
2. Registra un comentario, una acción de apoyo y una fecha de revisión. Guarda el caso como **En seguimiento**.
3. Comprueba que aparece en el historial y en **Seguimiento**.
4. En la ficha, actualiza la nota y la asistencia. Si dejan de existir señales, el caso se resuelve automáticamente y conserva los comentarios.
5. Cambia los parámetros y verifica que se recalculan las alertas. Filtra por curso y busca estudiantes en el padrón.

El selector **Claro / Oscuro** de la barra superior cambia la apariencia del portal docente. El modo claro usa blancos y grises con acentos verdes; la preferencia se conserva en este navegador, independientemente del aspecto del espacio del estudiante. Las direcciones antiguas de estudiantes redirigen a la organización por cursos.

## Asistente IA docente

La sección **Asistente IA** en `/docente/asistente` permite:

- Priorizar estudiantes usando las notas, faltas y tardanzas registradas y explicar las señales.
- Comparar cursos por proporción de estudiantes con indicadores y promedio registrado, sin juzgar la calidad del docente.
- Proponer planes de apoyo y redactar mensajes empáticos para un estudiante seleccionado.
- Consultar intervenciones pendientes y próximas revisiones.
- Abrir las fichas relacionadas y copiar las respuestas para revisarlas antes de usarlas.

El asistente tiene dos modos, identificados explícitamente en cada respuesta:

1. **Solo datos del portal** responde en el navegador con el padrón del docente. Por ejemplo, «¿Cuál es mi mejor alumno?» devuelve la mayor nota registrada y los empates en el contexto seleccionado.
2. **Automático** responde las consultas directas del padrón en el navegador y usa la función `adam-teacher-chat` para preguntas abiertas cuando el docente autoriza el envío. La función verifica la sesión institucional y el rol docente y reutiliza el proveedor configurado. Si se habilita el contexto privado, la función relee el padrón autorizado mediante RLS.

El selector de curso y estudiante delimita el contexto. Una consulta que identifica de forma inequívoca un curso completo también puede enfocar el análisis de sus estudiantes. La prioridad no equivale a un diagnóstico, y el sistema no afirma una mejora o empeoramiento de notas porque el padrón actual no contiene una serie histórica. Las respuestas y los mensajes son propuestas: no se envían comunicaciones ni se cambian calificaciones o seguimientos automáticamente.

La conversación permanece en la memoria de la página mientras se navega por el portal; se borra al recargar o cerrar sesión. No se almacena en las conversaciones personales del estudiante. Las respuestas anteriores conservan la etiqueta del contexto utilizado.

### Activar la IA generativa docente

El proyecto alojado tiene activa la función `adam-teacher-chat`. Su comprobación de capacidades exige una sesión docente; un GET anónimo devuelve HTTP 401. Para comprobar Gemini, entra con un docente autorizado, concede el permiso de envío y realiza una pregunta general sintética. En modo presentación el padrón permanece en el portal.

1. Aplicar las migraciones pendientes, incluyendo `20261204000200_adam_docente_ia_limites.sql`. Solo añade metadatos de consumo y una función de cuota; no almacena las consultas.
2. Configurar en el servidor el proveedor de IA ya autorizado mediante las variables `ADAM_AI_*` existentes. También pueden usarse sus equivalentes `ADAM_TEACHER_AI_*` para una configuración independiente. No se agrega ni se contrata un proveedor por defecto.
3. Configurar `ADAM_TEACHER_AI_ENABLED=true`. `ADAM_TEACHER_AI_PRESENTATION=true` habilita preguntas generales, sin adjuntar el padrón. Para habilitar el padrón como contexto con un proveedor autorizado, configurar `ADAM_TEACHER_AI_PRESENTATION=false` y `ADAM_TEACHER_AI_PRIVATE_INPUT=true`. Para los modelos alojados enrutados también se aplica `ADAM_AI_CLOUD_PRIVATE_INPUT` (o su equivalente docente). `ADAM_TEACHER_APP_ORIGIN` agrega orígenes exclusivos del asistente docente a los definidos en `ADAM_APP_ORIGIN`.
4. Desplegar la función `supabase/functions/adam-teacher-chat` con el procedimiento de Edge Functions del proyecto. No necesita una clave de servicio para leer el padrón: usa la clave pública y el JWT del profesor con RLS.
5. Entrar como docente autorizado, abrir el asistente en modo **Automático** y activar el permiso de envío antes de hacer una pregunta abierta.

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

En AdamIA, la sincronización está aplicada como `20261205000100` y la publicación de Realtime incluye los cursos asignados. El historial alojado ya registraba el portal docente como `20261204185320` y la cuota docente como `20261204185324`. Verifica esas equivalencias antes de gestionar las migraciones con la CLI.

1. Aplica las migraciones pendientes en orden en el proyecto compartido. La integración requiere `20261204000100_adam_portal_docente.sql`, `20261204000200_adam_docente_ia_limites.sql` y `20261205000100_adam_asignaciones.sql`. Usa el SQL Editor con acceso al proyecto o el flujo de migraciones del equipo con acceso a Postgres.
2. Configura la URL y la clave publicable del proyecto en las variables de Vite. Si se comparte una clave secreta, rótala desde **Project Settings → API Keys**.
3. El profesor verifica su correo institucional. Para habilitar el rol de la cuenta solicitada, el administrador ejecuta el siguiente SQL:

```sql
insert into public.adam_teachers (user_id)
select id
from auth.users
where lower(email) = '202411192@urp.edu.pe'
  and email_confirmed_at is not null
on conflict (user_id) do nothing;
```

4. El profesor entra por `/docente/acceso` y registra el padrón. Para verificar la integración, entra en otra sesión de navegador con la cuenta del alumno, comprueba el curso asignado y vuelve a guardar una nota desde el portal docente.

No incluir claves secretas en el frontend. La tabla de autorización no admite escrituras de `anon` ni `authenticated`. Para revocar el acceso sin borrar los registros, se debe gestionar una suspensión de la cuenta desde Supabase Auth; eliminar una fila de `adam_teachers` elimina en cascada sus registros docentes, por lo que esa operación no debe usarse como suspensión temporal.

## Cargar el padrón inicial de Sebastian Madrid

1. Aplica las migraciones pendientes, incluida `20261205000100_adam_asignaciones.sql`.
2. En **Authentication → Users**, asegúrate de que existan `202411192@urp.edu.pe` y `202411190@urp.edu.pe`. Puedes cargar el padrón antes de verificar al docente. Para acceder al portal institucional, cada titular verifica su correo. Después puede crear su contraseña en **Gestionar sesión**.
3. Ejecuta [padron-sebastian-madrid.sql](../supabase/fixtures/padron-sebastian-madrid.sql) tras aplicar las migraciones. Cada curso incluye a Sebastian, al alumno de correo `202111365@urp.edu.pe` y a 13 estudiantes ficticios con distintas calificaciones y asistencia. Los correos visibles de esos 13 registros son decorativos. Las asignaciones al alumno usan el correo institucional verificado.
4. Tras verificar el correo del alumno, abre **Mis cursos** y **Calificaciones** con la cuenta de Sebastian. Las notas iniciales son **16/20** en Matemática Discreta, **17/20** en Taller de Proyectos 2 y **18/20** en Arquitectura y Evolución de Software. Puedes ejecutar la carga otra vez sin duplicar registros ni reemplazar notas existentes.

El padrón sintético se ha comprobado en el Supabase alojado. Los titulares de cuentas institucionales pueden usar **Ingresar con un código por correo** para verificar su correo y después configurar su contraseña.

## Permisos y límites de esta entrega

Las tablas nuevas son `adam_teachers`, `adam_teacher_rules`, `adam_teacher_records`, `adam_teacher_alerts` y `adam_teacher_followups`. Todas tienen RLS. Cada profesor administra únicamente su propio padrón. Una cuenta institucional verificada no recibe automáticamente el rol docente.

Los estudiantes no pueden asignarse el rol, editar registros docentes ni escribir alertas o seguimientos. Las alertas se calculan mediante disparadores de PostgreSQL y el seguimiento pasa por una función que verifica al profesor y el caso. Los cursos y calificaciones usan políticas de lectura para el alumno asignado. Las tareas y recursos personales conservan sus permisos. Los profesores no obtienen acceso a conversaciones, recuerdos, notas privadas o archivos personales del estudiante.

Esta entrega usa **datos académicos registrados por el profesor**. No importa automáticamente las notas personales que un estudiante añade a su asistente, no integra el sistema oficial de la universidad y no publica recomendaciones en la vista del estudiante. Las notificaciones son internas al portal, sin envío de correo al docente. La conexión con AdamIA Core y las demás funciones existentes se conserva sin cambios.

## Validación

`npm run build` comprueba TypeScript y genera la aplicación. `npm test` incluye pruebas de límites de riesgo, ciclo del caso, migraciones PostgreSQL, autorización docente, bloqueo de cuentas sin verificar, aislamiento entre profesores y estudiantes, seguimiento atómico y protección de los datos personales existentes.

Las pruebas PostgreSQL comprueban la asignación antes de verificar el correo, el aislamiento entre alumnos, la actualización de notas y el rechazo de escrituras directas y de propuestas antiguas del asistente.
