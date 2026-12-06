# Integración académica para la sustentación

El recorrido utiliza el frontend local, el Supabase original y las dos cuentas institucionales preparadas para la exposición. El acceso admite contraseña o código por correo.

## Datos y recorrido local

Con Node.js 24, inicia `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`. Para el asistente estudiantil, inicia también Qwen y `npm run dev:assistant` según la [guía del modelo local](ARQUITECTURA-MULTIAGENTE.md#demostración-local).

Usa perfiles separados del navegador. El acceso docente está en [`/docente/acceso`](http://127.0.0.1:5173/docente/acceso) y el estudiantil en [`/acceso`](http://127.0.0.1:5173/acceso).

Desde **Mis cursos**, abre Arquitectura y Evolución de Software, Diseño de Software, Fundamentos de la Nube, Gestión de Proyectos o Matemática Discreta. En cada curso, **Publicaciones y notas** permite publicar tareas, exámenes y materiales y registrar calificaciones. La ruta anterior `/docente/gestion` redirige a **Mis cursos**.

1. En el portal docente, abre la ficha del estudiante para ver el historial de evaluaciones, la asistencia y las señales de riesgo.
2. En el portal estudiantil, selecciona el curso en **Calificaciones**. En **Mi progreso**, marca los cursos que quieres comparar por fecha. En **Mis cursos**, abre el detalle para consultar el material, el anuncio, la asistencia y la recomendación.
3. En **Calendario académico**, abre una tarea o un examen publicado y consulta su fecha y su origen docente. Las entregas se identifican como vencimientos y no bloquean una franja horaria.
4. En **Asistente IA**, con el contexto académico autorizado, pide un diagnóstico y un plan. Declara disponibilidad de los próximos siete días. Abre **Ver ejecución de agentes**, revisa la propuesta y aplica el cambio. La confirmación vuelve a comprobar los cruces con eventos personales y exámenes.

## Persistencia y permisos

```mermaid
flowchart LR
  Docente --> Curso[Curso compartido]
  Curso --> Matrículas
  Curso --> Publicaciones[Tareas, exámenes, anuncios y materiales]
  Curso --> Evaluaciones
  Evaluaciones --> Notas[Calificaciones ponderadas]
  Matrículas --> Alumno
  Notas --> Alumno
  Publicaciones --> Alumno
  Alumno -->|Contexto autorizado| Core[Core y cinco agentes]
  Core -->|Confirmación humana| Agenda[Agenda personal]
```

- `adam_classes` identifica al docente propietario. `adam_teacher_records` y `adam_courses` vinculan el padrón con las matrículas. Las asignaciones anteriores siguen disponibles como cursos del sistema previo.
- `adam_class_posts` conserva una fila por publicación. El curso, las tareas y el calendario consultan esa fila. Las publicaciones se actualizan al volver al portal y cada ocho segundos en una pestaña visible. Las notas usan Realtime y una consulta periódica de respaldo.
- `adam_assessments` conserva fechas y ponderaciones. `adam_save_assessment_score` comprueba que el docente sea dueño de la evaluación y que la matrícula esté activa. Las notas persistidas alimentan el promedio del alumno, el historial docente y los agentes. La asistencia se registra como totales de clases, faltas y tardanzas. Las recomendaciones compartidas se muestran en la cuenta destinataria.
- Core coordina Datos, Detector, Explicador, Orientador y Seguimiento. El Explicador y el Orientador pueden inferir con Qwen, y la traza recoge los intentos, tiempos y tokens informados por el proveedor. [Arquitectura y trazas](ARQUITECTURA-MULTIAGENTE.md)

## Validación y migración pendiente

```powershell
npm test
npm run build
npm run test:browser
```

El Supabase original registra 75 matrículas y 300 calificaciones. Cada curso comparte el mismo padrón de 15 estudiantes, con cuatro notas por matrícula y una evaluación pendiente. Las notas de los 14 registros sintéticos sin cuenta se consultan desde el portal docente. La cuenta estudiantil conserva su historial y muestra 03/20 como nota de demostración en Matemática Discreta.

Las migraciones de [edición de notas ponderadas](../supabase/migrations/20261206082500_adam_editar_nota_ponderada.sql) y [notas del padrón sintético](../supabase/migrations/20261206143751_adam_notas_padron_sintetico.sql) se aplicaron después de verificar un respaldo lógico cifrado. La [prueba SQL](../tests/shared-coursework.test.mjs) cubre la edición con el 100 % del peso evaluado y el aislamiento de las notas sintéticas.

En el ensayo del 6 de diciembre de 2026 se comprobó la persistencia de las notas, el calendario, las publicaciones y el seguimiento. Qwen informó 143 tokens para el Explicador y 195 para el Orientador. Las cinco etapas dejaron una traza persistente y el plan se guardó tras la confirmación explícita. El ensayo usó las cuentas sintéticas eliminadas después de la validación.
