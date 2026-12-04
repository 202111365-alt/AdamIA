# Auditoría funcional de AdamIA

## Cierre de la revisión multiagente · 4 de diciembre de 2026

Rama `feature/adamia-multiagente`. El [Explicador](../supabase/functions/adam-chat/agent-explainer.ts) y el [Orientador](../supabase/functions/adam-chat/agent-advisor.ts) realizan inferencias separadas mediante el proveedor existente. El Explicador decide qué evidencia priorizar y el Orientador asigna actividades a los horarios previamente validados. Cada uno tiene instrucciones y un contrato de salida propios. AdamIA Core conserva el cálculo de notas, el control de horarios y la confirmación de las escrituras.

### Calidad y consistencia con el modelo real

Qwen2.5 1.5B en llama.cpp ejecutó cuatro casos sintéticos tres veces cada uno. Pasaron las 48 comprobaciones. Cada caso produjo la misma respuesta, horarios y actividades en sus tres repeticiones. Los tiempos corresponden al equipo de prueba y los tokens son los reportados por el proveedor.

| Subagente | Llamadas válidas | Duración por llamada | Tokens por llamada | Tokens totales |
| --- | ---: | ---: | ---: | ---: |
| Explicador | 12 de 12 | 0,99–1,86 s | 155–197 | 1986 |
| Orientador | 9 de 9 | 0,92–2,00 s | 164–214 | 1634 |

| Caso | Resultado en las tres repeticiones | Duración del flujo | Tokens en las tres repeticiones |
| --- | --- | ---: | ---: |
| Parcial con examen próximo | Conservó 8/20, el 60 % evaluado y la meta de 15,5/20 en el peso restante. Preparó un bloque de 18:00 a 18:45. | 1,98–3,19 s | 961 |
| Cero y curso sin notas | Distinguió ambos estados, explicó por qué la meta de 22/20 es inalcanzable y mantuvo la prioridad del curso con riesgo. | 3,14–3,87 s | 1225 |
| Conflictos de calendario | Usó el único bloque libre de 19:00 a 19:45 y omitió la otra franja ocupada. | 2,05–2,50 s | 969 |
| Disponibilidad ambigua | Pidió días y horas. El Explicador respondió con el diagnóstico y Core omitió el Orientador y el lote. | 0,99–1,03 s | 465 |

El ensayo ejercitó el adaptador y la orquestación con inferencia HTTP real, datos sintéticos y un puerto de propuestas de prueba. El total fue de 3620 tokens en 21 llamadas. Los fallos de transporte, tiempo de espera y contrato se ejercitaron con respuestas interceptadas en el conjunto automatizado. [Informe JSON por llamada y repetición](evidencias/subagentes-2026-12-04.json)

### Regresión y migración

- `npm test` pasó 52 pruebas. PGlite aplicó la migración `20261204000300` a una base poblada, comparó filas anteriores de diez tablas y verificó RLS y permisos de la nueva RPC. La prueba siguiente confirmó la propuesta creada antes de migrar y comprobó una propuesta híbrida, su idempotencia y la escritura atómica en tareas y calendario.
- `npm run build` compiló TypeScript y Vite con el aviso existente de tamaño de los paquetes. Deno verificó las entradas alojada y local de `adam-chat`. El proyecto carece de un comando de lint.
- Chromium comprobó diez rutas a 1440, 768, 390 y 320 px sin errores inesperados. Cubrió el acceso, el apodo inicial, el menú anclado al avatar y el cierre de sesión, cursos, tareas, calendario, calificaciones, recordatorios, recursos y PWA con Supabase interceptado. El asistente verificó adjuntos, privacidad, confirmación y recarga del visor a 1440, 768 y 390 px. Las capturas contienen datos sintéticos. [Escritorio](evidencias/visor-1440.png) · [Tableta](evidencias/visor-768.png) · [Móvil](evidencias/visor-390.png)

### Verificaciones pendientes para la entrega

- **OTP en Supabase alojado.** El inventario previo encontró `adam-chat` v2 activa, RLS en mensajes y el esquema anterior de propuestas. El estado del esquema después de la autorización figura en la sección de actualización. La prueba completa requiere una sesión OTP institucional. [Procedimiento de la prueba alojada](ARQUITECTURA-MULTIAGENTE.md#prueba-otp-en-supabase-alojado)
- **R1–R10.** El cotejo posterior se documenta con los requisitos del apartado 6 de *Trabajo Final 2026-2*. [Matriz de trazabilidad](ARQUITECTURA-MULTIAGENTE.md#matriz-de-trazabilidad-r1r10)

### Validación de la versión candidata para el 6 de diciembre

La revisión empezó en `5707fd6`, con el árbol limpio. GitHub confirmó que `origin/feature/adamia-multiagente` seguía en `f81b025`, después de `824b689`. Los tres commits exclusivos de `main` eran merges y el comparador no mostró diferencias de archivos entre el ancestro común y `main`.

- **Supabase.** El proyecto compartido ejecuta PostgreSQL 17.12 y mantiene RLS en mensajes. Están presentes `adam_finish_chat`, `adam_confirm_chat_change` y la infraestructura de Core. Siguen pendientes la columna `agent_execution`, la firma de `adam_finish_agent_chat`, el índice de calendario y las migraciones del portal docente. El inventario registra seis migraciones con marcas de tiempo diferentes a las del repositorio. Las 13 migraciones del repositorio se ejecutaron en PGlite, incluida la actualización con datos y propuestas anteriores. [Conciliación y prueba OTP](ARQUITECTURA-MULTIAGENTE.md#prueba-otp-en-supabase-alojado)
- **Subagentes.** El Explicador aplica la recomendación directamente cuando solo hay un curso y una opción válida. El Orientador solo acepta simulacros que terminen antes del examen o a la hora de inicio. Una asignación fuera de ese límite activa la recuperación con el plan verificado.
- **Inferencia real.** Qwen2.5 1.5B en llama.cpp pasó las 48 comprobaciones de los cuatro casos de referencia, cada uno con tres repeticiones de resultado idéntico. El Orientador consumió 1503 tokens en nueve llamadas, un 8 % menos que la referencia de 1634. El Explicador conservó los 1986 tokens en doce llamadas. En total se consumieron 3489 tokens. La duración por llamada fue 1,05–2,23 s para el Explicador y 1,11–2,13 s para el Orientador. La prueba de una única recomendación verificó cero llamadas de ese agente mediante un proveedor interceptado. [Informe de la repetición](evidencias/subagentes-estabilizacion-2026-12-04.json)
- **Regresión local.** Pasaron 54 pruebas con `npm test`, la compilación con `npm run build`, `deno check` para las dos entradas de `adam-chat` y `deno lint` para los dos módulos modificados. Vite mantuvo el aviso de dos paquetes superiores a 500 kB. Playwright MCP comprobó las diez rutas a 1440, 768, 390 y 320 px y el asistente a 1440, 768 y 390 px, con Supabase interceptado. Se inspeccionaron las tres capturas nuevas del visor. También se verificó la instalación de la PWA y su aviso sin conexión sobre la compilación de producción.
- **Cotejo académico.** Se revisó el apartado 6 del documento oficial *Trabajo Final 2026-2*. La matriz identifica la evidencia disponible para R1–R10. Sigue pendiente la confirmación del alcance temático de la propuesta de la semana 13 y la prueba OTP de esta versión en un proyecto aislado autorizado. [Matriz oficial](ARQUITECTURA-MULTIAGENTE.md#matriz-de-trazabilidad-r1r10)

### Compatibilidad para la integración

- El ensayo de actualización aplicó `20261204000300` después de crear un padrón docente, una alerta, un seguimiento y un consumo de la cuota de IA. Verificó la conservación de esos datos, la cuota acumulada y los permisos entre docentes y estudiantes. [Prueba SQL del portal](../tests/teacher.test.mjs)
- Playwright MCP abrió la demostración docente, guardó una intervención desde una alerta y la recuperó al recargar. Comprobó la ficha a 1440, 768 y 390 px sin errores de consola. La demostración usa el almacenamiento del navegador.
- Las puntas revisadas de `frontend/adamia-interacciones` (`d1c1b14`) y `feature/adamia-funcional` (`04c736c`) ya son ancestros de `feature/adamia-multiagente`. Sus cambios están incorporados en el historial de la candidata. Vuelve a comparar la rama de trabajo del compañero cuando tenga nuevos commits.
- El inventario anterior encontró las dos tablas de memoria estudiantil y la RPC anterior de finalización. El portal docente y su cuota seguían pendientes. [Orden de migración y ensayo](ARQUITECTURA-MULTIAGENTE.md#actualización-segura-de-supabase)

### Actualización del Supabase autorizado

- Se verificaron PostgreSQL 17.12, las firmas de Core y los permisos existentes en `ifsckqkuejbgtrjscugh`. El respaldo previo se cifró y guardó fuera de Git. Incluyó 15 tablas de AdamIA y el historial de migraciones. Se verificó su integridad por SHA-256. La restauración de las tablas de la aplicación en PGlite confirmó que la migración conserva todas las filas antes y después. El respaldo excluye las tablas de Auth y los secretos.
- Supabase registró la migración estudiantil como `20261204184102`. El catálogo confirmó `adam_messages.agent_execution`, el índice de calendario y `adam_finish_agent_chat`, con RLS en mensajes y ejecución exclusiva de `service_role` entre los roles API. La Data API devolvió HTTP 401 al consultar la traza como anónimo. Los 28 mensajes existentes se conservaron y permanecieron sin trazas añadidas. La intervención se limitó al esquema estudiantil.

### Preparación de la versión en la nube

- Un respaldo cifrado actualizado y restaurado en una base desechable permitió ensayar el orden real de actualización. Supabase registró el portal docente como `20261204185320` y su cuota de IA como `20261204185324`. Los 28 mensajes y el curso previo permanecieron en la base. La activación del portal conservó la autorización por cuenta.
- El paquete candidato usó dos JWT reales de Supabase Auth antes del despliegue. Rechazó solicitudes sin JWT con 401, un JWT inválido con 403 y la petición autenticada sobre un mensaje ajeno con 404. La cuenta propietaria obtuvo 200 y recuperó la respuesta persistida respetando el consentimiento. RLS ocultó los cursos, preguntas y respuestas a la segunda cuenta. Se retiraron solo las cuentas sintéticas de la prueba.
- En Supabase alojado se comprobó el padrón docente, la creación automática de alertas y el guardado del seguimiento. Un segundo profesor y un estudiante obtuvieron cero filas ajenas. La cuota se concedió al profesor autorizado. Las tres cuentas de prueba se retiraron al finalizar.
- Supabase activó `adam-chat` v3 y `adam-teacher-chat` v1. La primera conserva la validación de JWT institucional dentro de la función. La segunda valida el JWT en la puerta de entrada y comprueba la membresía docente en el servidor. Una prueba HTTP contra ambos endpoints alojados confirmó el rechazo con 403 desde un origen no autorizado.
- Las 54 pruebas y la compilación de Netlify pasaron. El bundle de producción habilita el asistente y contiene rutas para las funciones alojadas, sin endpoints de inferencia en la computadora del usuario. Quedan por verificar el dominio HTTPS definitivo, las credenciales del proveedor gratuito y el recorrido completo con OTP. [Configuración de Netlify y del proveedor](ASISTENTE-IA.md#configuración-para-una-publicación-posterior)

## Verificación histórica · 3 de diciembre de 2026

Rama `feature/adamia-funcional`. Los apartados siguientes registran las verificaciones de esa versión y su integración posterior.

- **Supabase alojado** significa que se usó `ifsckqkuejbgtrjscugh` con una sesión OTP institucional real y registros temporales. La prueba confirmó su eliminación. Conservó las preferencias existentes.
- **PostgreSQL local** significa que PGlite ejecutó las migraciones reales con roles y cuentas de prueba.
- **Playwright** significa que Chromium ejecutó el frontend y se interceptaron las llamadas de Supabase. El navegador verificó interacciones y estados de la interfaz con datos de prueba.

## Matriz

| Funcionalidad y ruta | Estado | Hallazgo y corrección | Evidencia |
| --- | --- | --- | --- |
| Acceso y sesión (`/acceso`, `/cuenta`, rutas protegidas) | OTP, cierre y redirección verificados en vivo | La cuenta institucional inició sesión y cargó el espacio. Al cerrar sesión desde `/cuenta`, una visita a `/tareas` redirigió a `/acceso` conservando el destino. El error de código, el límite al reenvío y el cambio de correo se comprobaron en Playwright. Queda pendiente repetir con dos sesiones OTP reales activas. | Sesión OTP real, cierre desde el botón de cuenta y Playwright. |
| Acceso alternativo (`/auth/qr`, `/auth/callback`) | QR bloqueado en el proyecto alojado | `adam-qr` responde `404`. La firma `adam_qr_start(text,text)` devuelve `PGRST202` al consultarla con entradas inválidas. La migración quinta ofrece esa firma en local. La ruta anterior de retorno redirige al acceso o al panel según la sesión. | Sondas HTTP y RPC reales. PostgreSQL local comprobó caducidad, límite de intentos y canje único. Playwright comprobó el flujo QR entre dos perfiles simulados. |
| Inicio (`/dashboard`) | Navegación y proyecciones verificadas en navegador | Las tarjetas usan tareas, cursos, notas y estudios guardados. Los vínculos de entrega apuntan al identificador de la tarea para distinguir títulos iguales. | Playwright verificó el estado vacío, saludo, panel, mapa 2D y acceso al detalle. CRUD de las fuentes verificado en vivo. |
| Menús, búsqueda y avisos | Verificados en navegador | La búsqueda, el calendario, el panel y los avisos abrían resultados por título. Ahora abren el registro seleccionado por ID. Los avisos se muestran dentro de AdamIA según las preferencias. | Playwright abrió la búsqueda con teclado, siguió un aviso y recorrió la navegación móvil. El guardado de recordatorios se verificó en vivo. |
| Cursos (`/cursos`, `/cursos/:id`) | Alta, consulta, edición y baja verificadas en vivo | Faltaba eliminar desde el detalle. Se añadió confirmación con aviso sobre tareas, eventos, recordatorios, recursos y notas vinculados. Se validan nombres en blanco y el máximo de 100 unidades. | API del repositorio real. Playwright verificó editor, búsqueda, favoritos, vista de lista y confirmación de baja. |
| Tareas (`/tareas`) | Alta, consulta, edición y baja verificadas en vivo | El estado podía contradecir el porcentaje de avance. El formulario mantiene coherentes los dos controles y permite asignar «Sin curso» aunque existan cursos. | Supabase real guardó la edición y eliminó en cascada el evento y el recordatorio. Playwright comprobó completar y reabrir. |
| Calendario (`/calendario`) | Eventos manuales y sincronización verificados en vivo | Los eventos de entrega se administran mediante su tarea. El enlace ahora lleva a esa tarea exacta. Cambiar el título o fecha actualiza el mismo evento. | CRUD real de evento manual y verificación del evento generado. Playwright probó controles de período y vistas. |
| Recordatorios y entregas | Programación y descarte verificados en vivo | Se confirmó el registro único por tarea, su reprogramación y su descarte persistente. Se eliminan con la tarea. El recordatorio conserva la fecha y hora elegidas y se muestra dentro de AdamIA. | Alta, consulta, cambio, descarte y cascada en Supabase real. Playwright recorrió el formulario. |
| Recursos (`/recursos`) | Alta, consulta, edición y baja verificadas en vivo | Era posible guardar entradas vacías y faltaba la baja. PDF, video y enlaces requieren URL HTTPS o HTTP. Las notas requieren texto o enlace. La baja pide confirmación. | CRUD real de un apunte. Playwright probó el formulario y su eliminación. Los recursos enlazados dependen de la URL guardada por el estudiante. |
| Calificaciones (`/notas`) | CRUD y promedio verificados en vivo | Se confirmó una nota de cero, el reemplazo de la nota en la misma fila y el rechazo del peso acumulado superior al 100 %. El panel general calcula una media de los cursos con notas, con igual peso por curso. | Repositorio y trigger del Supabase real. Casos unitarios de cero, pesos fraccionarios y meta alcanzable. |
| Simulador y sustitución (`/notas`) | Cálculo verificado en local y navegador | Faltaba probar qué ocurriría al sustituir una evaluación. El simulador conserva su peso, recalcula la proyección y deja intacta la nota persistida. La sustitución manual y permanente se hace editando la evaluación. | Unitarias y Playwright, con una proyección que pasó de 15 a 12 sin cambiar la nota registrada. |
| Progreso y estudio (`/progreso`) | Registro de estudio verificado en vivo | Solo existía el alta. Se añadieron consulta, edición y baja con confirmación, usando la misma tabla de estudio. El gráfico usa notas registradas y las horas usan los registros de estudio. | CRUD real de sesiones y Playwright en el formulario móvil. |
| Apodo y preferencias (`/configuracion`) | Persistencia de la cuenta verificada en vivo | La consulta institucional recuperó el apodo y la configuración guardados. Se comprobó que una escritura parcial de la meta mantiene exactamente el resto de los campos. La vista recarga datos al recuperar el foco. Falta repetir con dos sesiones OTP reales independientes. | Supabase real. Playwright cubrió alta y edición de apodo, período, tema, acento, avisos y fijación de la barra. |
| Aislamiento privado de las diez tablas | Acceso anónimo comprobado en vivo y aislamiento entre alumnos comprobado en PostgreSQL local | Se rechazó o filtró toda lectura anónima en producción. Se comprobó el aislamiento de lectura, modificación, borrado y referencias ajenas con dos identidades locales. Falta repetir la prueba cruzada con una segunda cuenta URP real autorizada. | Sonda anónima contra las diez tablas alojadas y `tests/database.test.mjs`. |
| Asistente e historial (`/asistente`) | Historial real verificado. La función aún no estaba desplegada en esa revisión. | Supabase guardó y recuperó dos mensajes del mismo hilo y los borró con su conversación. En ese corte, `adam-chat` respondía `404`. Se corrigió la sugerencia que insinuaba acceso automático a tareas y se añadió el reintento sin duplicar la pregunta. | Historial alojado y pruebas locales de reintentos y permisos. El cierre del 4 de diciembre recoge la evidencia vigente de ambos subagentes. |
| Errores y cambios concurrentes | Correcciones verificadas en código y operaciones reales | Las mutaciones que afectaban cero filas podían aparentar éxito. Las bajas y descartes ahora comprueban la fila. Una escritura confirmada seguida de un fallo de lectura indica qué ocurrió y ofrece reintentar. Se añadieron lecturas paginadas y ordenadas. | Operaciones reales, compilación, pruebas de base y ejercicio de operaciones en Playwright. |
| Navegación y PWA | Navegación verificada con datos reales en Chromium. Pendientes dispositivos físicos | Nueve vistas principales cargaron con Supabase real a 1440 y 390 px, sin desborde horizontal ni aviso de datos. Playwright recorrió diez vistas a 1440, 768, 390 y 320 px y comprobó el menú móvil y el almacenamiento del aviso público sin conexión. La instalación en dispositivos reales queda pendiente. | Sesión institucional real, Playwright sin errores inesperados y capturas locales `auditoria-notas-*.png`. |

## Evidencias y reproducción

- `node tests/live-supabase.mjs` pasó **14 comprobaciones** en Supabase alojado. La sonda adicional de la firma QR reportó `PGRST202`. El script usa el perfil dedicado de Chromium en el puerto `9227`, con AdamIA en `http://127.0.0.1:5173` y una sesión OTP iniciada manualmente. `--compare` compara las preferencias de un segundo perfil en el puerto `9228` sin imprimirlas. `--logout-first` cierra el primer perfil y comprueba el segundo, si ambos están autenticados con la misma cuenta.
- `npm test` pasó 10 pruebas. `npm run build` compiló TypeScript y Vite. Vite mantiene un aviso por tamaño del paquete principal y de módulos cargados bajo demanda. El repositorio carece de un script de lint.
- Playwright ejecutó `tests/playwright.mjs` sobre una compilación con `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_playwright_fixture` y `VITE_ADAM_PUBLIC_ORIGIN=https://adamia-browser.example`, servida en `127.0.0.1:5195`. El resultado tuvo siete grupos de comprobaciones y cero errores inesperados. Se inspeccionaron capturas en tres tamaños.
- Supabase alojado devolvió `404` para ambas Edge Functions. No se desplegaron funciones ni se modificó el esquema alojado durante la auditoría.

## Verificación posterior a la integración

- `npm test` pasó 15 pruebas. PGlite verificó la creación, la edición y la eliminación de la memoria de estudio, su límite de 1200 caracteres y el aislamiento entre dos cuentas institucionales. Las pruebas del contexto académico verificaron que la consulta filtra por estudiante y curso antes de limitar las tareas y los exámenes.
- Playwright comprobó el guardado, la recarga, el uso autorizado y la eliminación de la memoria. El asistente y las diez rutas principales se comprobaron a 1440, 768, 390 y 320 px, sin errores inesperados del navegador. El flujo de adjuntos y la confirmación de propuestas se probaron con Supabase interceptado.
- Qwen2.5 1.5B en llama.cpp pasó cinco casos con datos de prueba. En el caso de memoria, usó el martes y los 25 minutos guardados. Para el cálculo ponderado, dio 8,5/20 como la nota mínima en el 40 % pendiente.
- `npm run build` compiló el sitio y `deno check --cached-only` verificó `adam-chat` y `adam-qr`.

## Activación de Supabase alojado

- Se aplicaron las cuatro migraciones pendientes y se desplegó `adam-chat`. La base alojada confirmó la protección de la memoria con RLS y el acceso exclusivo de la función a la escritura de respuestas.
- `tests/live-chat.sql` comprobó aislamiento de memoria y contexto académico entre dos identidades institucionales sintéticas. La consulta autorizada devolvió 8,6 puntos acumulados al 60 % de peso y una nota mínima de 8,5/20 para la meta de 12. La reversión de las identidades de prueba se comprobó después, desde otra consulta.
- El PDF de prueba pasó por el extractor de la Edge Function y Qwen2.5 1.5B respondió con contenido del documento. SmolVLM identificó el PNG rojo. Para probar la respuesta desde una sesión OTP en el sitio falta la configuración de los secretos del proveedor y del origen.
- Gemma 4 dio la nota y la disponibilidad correctas con datos sintéticos en el Playground de Cloudflare. En una ejecución local, Qwen2.5 1.5B falló la comprobación estricta de memoria al cambiar 25 minutos a 30 y asignar una hora que no se había indicado.

## Verificación del asistente local

- En el backend local se comprobó `403` para orígenes ajenos y `401` para consultas sin sesión. Supabase alojado verificó de nuevo el aislamiento de la memoria y el contexto, el cálculo de 8,5/20 y los permisos de escritura del servidor. Las identidades SQL de prueba se revirtieron.
- Qwen local pasó cinco escenarios, incluido el caso de memoria corregido con el martes y una duración de 25 minutos. El mismo adaptador leyó un PDF válido y detectó un PDF sin texto. SmolVLM identificó un PNG rojo. Estas pruebas usaron inferencia real con datos sintéticos.
- Pasaron 17 pruebas unitarias y de PGlite, `npm run build` y la comprobación de tipos en Deno. Playwright abrió el acceso local real a 1440, 768, 390 y 320 px sin desborde ni errores JavaScript. Las pruebas anteriores del chat con Supabase interceptado siguen siendo pruebas de interfaz simuladas.
- La prueba de extremo a extremo con dos sesiones reales de Supabase pasó con el backend y los modelos locales. Verificó el aislamiento de memoria y conversaciones, el consentimiento por consulta, la nota mínima de 8,5/20, el análisis del PDF, el reconocimiento del PNG y la persistencia de las respuestas. Se eliminaron las dos cuentas sintéticas y sus registros.
- Se verificó la sesión con el cliente publicable y el JWT del estudiante. Una caída de conexión con Supabase devuelve `502` con un mensaje de conexión. La prueba de extremo a extremo usa sesiones sintéticas y modelos reales. La revisión de la interfaz con OTP se documenta por separado.
