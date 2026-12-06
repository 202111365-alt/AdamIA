# Integración académica para la sustentación

La demostración apunta al Supabase original de AdamIA y usa el frontend local. El catálogo original mostró dos docentes y cuatro estudiantes verificados, ocho cursos estudiantiles, siete notas y 91 mensajes al momento de la revisión. El proyecto QA permanece separado.

## Revisión previa y respaldo

| Migración pendiente en el proyecto original | Alcance |
| --- | --- |
| `20261206061053_adam_horarios_sin_cruces_nocturnos.sql` | Revalida los cruces de medianoche al confirmar un plan. |
| `20261206071038_adam_cursos_compartidos.sql` | Añade cursos con docente propietario, publicaciones y evaluaciones. Vincula las matrículas existentes por su nueva columna opcional. Añade el vínculo evaluación–nota, RPC, índices y políticas RLS. |
| `20261206071419_adam_agenda_y_recomendaciones.sql` | Añade recomendaciones privadas y consultas de agenda. Los planes comprueban los exámenes de la matrícula antes de confirmarse. |

Los enlaces nuevos admiten `NULL`. El padrón y la nota única de cursos anteriores conservan su comportamiento. Las migraciones no migran ni eliminan filas históricas. La creación de índices y la validación de restricciones pueden tomar bloqueos breves. Verifica el catálogo antes de aplicar y concilia las versiones históricas de nombre local y remoto. [Migraciones](../supabase/migrations/)

1. Antes de aplicar, exporta un respaldo lógico privado del Supabase original que incluya `public`, `adam_private`, `auth` y `supabase_migrations`. Para esta exportación se requiere acceso de PostgreSQL. Conserva también las configuraciones de Auth y Edge necesarias para restaurar el servicio. [Respaldos de Supabase](https://supabase.com/docs/guides/platform/backups)
2. Verifica que el archivo pueda leerse y que incluya cuentas, matrículas, notas, conversaciones y trazas. Si usas un volcado personalizado, comprueba su índice con `pg_restore --list`. Registra fecha y SHA-256. Mantén los respaldos y las credenciales en un destino privado fuera de Git.
3. Tras autorización explícita, aplica las migraciones en orden. Coteja el inventario previo con el posterior antes de sembrar las cuentas. Comprueba la visibilidad de notas y propuestas anteriores. Detén la secuencia ante cualquier error. Para desactivar el recorrido, vuelve a la versión anterior del frontend local y conserva las filas añadidas. Cualquier restauración que reemplace datos requiere una decisión separada.

## Flujo y entidades

```mermaid
flowchart LR
  Docente -->|JWT y RLS| Curso[Curso compartido]
  Curso --> Padron[Padrón y matrículas]
  Curso --> Publicaciones[Tareas, exámenes, anuncios y materiales]
  Curso --> Evaluaciones[Evaluaciones y ponderaciones]
  Evaluaciones -->|RPC docente| Notas[Calificaciones]
  Padron -->|Vista propia| Alumno
  Publicaciones -->|Una publicación por curso| Alumno
  Notas -->|RLS por titular| Alumno
  Alumno -->|Contexto con consentimiento| Core[Core y cinco agentes]
  Core -->|Confirmación humana| Agenda[Agenda personal]
```

- `adam_classes` identifica el curso y su profesor. `adam_teacher_records` contiene el padrón y la matrícula. `adam_courses` mantiene el espacio de cada alumno y sus identificadores anteriores.
- `adam_class_posts` guarda una sola fila por publicación. Tareas, calendario y curso consultan la misma fuente. Los cambios de notas reutilizan Realtime. Las publicaciones se actualizan al volver al portal y cada ocho segundos mientras la pestaña está visible.
- `adam_assessments` guarda fechas y pesos. `adam_save_assessment_score` valida el docente, la matrícula y la nota. `adam_grades` alimenta Calificaciones y Core. El promedio recalculado alimenta las alertas existentes. El simulador guarda únicamente la meta.
- `adam_attendance_for_student` devuelve la asistencia propia. `adam_student_recommendations` conserva los mensajes compartidos explícitamente. Los comentarios internos de seguimiento siguen en el portal docente. Los avisos internos muestran exámenes y entregas próximas y anuncios recientes.
- `coursework.tsx` usa el repositorio docente para las operaciones. `academic/repository.ts` carga datos propios y compartidos. `agent-data.ts` y `context.ts` adaptan los datos de Supabase. Core sigue siendo el **Orchestrator**, con cinco etapas y confirmación humana. `routing.ts` selecciona una estrategia de inferencia y recuperación. Los repositorios, adaptadores y la fachada `prepareCore` mantienen separadas las capas. [Arquitectura y trazas](ARQUITECTURA-MULTIAGENTE.md)

## Cuentas y recorrido

El script verifica las dos cuentas docentes y reutiliza los cuatro estudiantes existentes sin cambiar sus contraseñas. Lee esas seis cuentas desde `.env.adam-sustentacion-padron.local`, ignorado por Git. Prepara once estudiantes sintéticos con correo verificado y crea el curso `Demo · Arquitectura y Evolución de Software` con 15 matrículas. Las claves nuevas quedan en `.env.adam-sustentacion.local`. El docente de demostración usa su archivo anterior `.env.adam-demo.local`. El acceso institucional conserva contraseña y OTP. [Script de siembra](../supabase/fixtures/seed-sustentacion.mjs)

Después del respaldo, autorización y migraciones, ejecuta desde la raíz:

```powershell
$env:ADAM_DEMO_APROBADA = 'true'
node --env-file=.env.local --env-file=.env.adam-chat.local --env-file=.env.adam-sustentacion-padron.local supabase/fixtures/seed-sustentacion.mjs --aplicar
```

Inicia Vite, Deno y Qwen según la [guía local](ARQUITECTURA-MULTIAGENTE.md#demostración-local). Usa dos perfiles de Chrome con `/docente/acceso` y `/acceso` en `http://127.0.0.1:5173`. Usa el docente Demo y el `ALUMNO_05`.

1. En **Gestión académica**, selecciona el curso de 15 matrículas y publica una tarea para mañana. Con el alumno abre **Mis tareas** y **Calendario**. Edita la fecha y comprueba la actualización. Abre el evento para mostrar su origen y los permisos de solo lectura.
2. Publica un examen. Crea dos evaluaciones con 40 % y 60 % y asigna `08` en la primera al alumno 05. En **Calificaciones**, comprueba `8/20`, `40 %` evaluado y una evaluación pendiente. Abre el simulador para hacer una proyección sin cambiar la nota. El compañero matriculado puede ver la tarea y sus propias evaluaciones.
3. Con el permiso académico del alumno, pide «Analiza mis calificaciones y crea un plan de estudio». Responde con un rango de los próximos siete días que incluya el examen. Abre **Ver ejecución de agentes**, confirma el plan y recarga la conversación y la agenda. Revisa la alerta desde el portal docente. El segundo profesor puede probar la restricción con acceso de su titular.

El guion en Chrome usa el frontend local, Supabase original y las cuentas de demostración por contraseña. Requiere las migraciones aplicadas, el curso sembrado y el modelo en ejecución. [Validación real de los dos portales](../tests/live-academic-coursework.mjs)

```powershell
node --env-file=.env.local --env-file=.env.adam-demo.local --env-file=.env.adam-sustentacion.local tests/live-academic-coursework.mjs
```

| Integrante | Tiempo | Qué mostrar |
| --- | ---: | --- |
| 1 | 2–3 min | Problema, Auth, curso y 15 matrículas. Diagrama y `adam_classes`. |
| 2 | 3 min | Publicación, edición y calendario en dos sesiones. `coursework.tsx` y RLS. |
| 3 | 3 min | Nota, ponderación, simulador e indicador docente. `adam_save_assessment_score`. |
| 4 | 4–5 min | Cinco agentes, inferencias, traza persistida y confirmación. `agent-orchestrator.ts` y el visor. |

## Evidencia y límites

`npm test` pasó 61 pruebas y `npm run build` generó la distribución local. Deno verificó los tipos de las funciones. `tests/shared-coursework.test.mjs` aplica las migraciones en PostgreSQL embebido y verifica 15 matrículas, edición y borrado de publicaciones, notas idempotentes, aislamiento, asistencia, recomendaciones y conflicto con un examen. [Pruebas SQL](../tests/shared-coursework.test.mjs)

El recorrido de Chromium con una API de prueba usó sesiones separadas, publicó y editó una tarea, verificó su calendario de solo lectura, registró 8/20 con peso 40 % y comprobó la desaparición del evento al eliminar la tarea. Calificaciones se inspeccionó a 390, 768 y 1440 px. [Prueba de interfaz](../tests/playwright-coursework.mjs)

Una consulta de solo lectura a la cuenta sintética existente del Supabase original, con el código nuevo y Qwen local, ejecutó las cinco etapas y preparó una propuesta. El Explicador informó 141 tokens y el Orientador 154. La ejecución no guardó una traza ni confirmó el plan. El recorrido integrado con publicaciones y notas nuevas del Supabase original queda pendiente hasta verificar el respaldo y aplicar las migraciones. [Guion del recorrido real](../tests/live-academic-coursework.mjs)
