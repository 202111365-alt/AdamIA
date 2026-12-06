# Arquitectura multiagente de AdamIA

La [integración académica](INTEGRACION-ACADEMICA.md) documenta cómo las publicaciones, evaluaciones y matrículas docentes alimentan a los agentes y al calendario del alumno.

AdamIA conserva los portales estudiantil y docente. El flujo de diagnóstico y planificación parte de `/asistente` y usa React, Supabase Auth, PostgreSQL y una función Edge de Supabase. El runtime local de Deno ejecuta el mismo controlador de chat y se conecta a un proveedor compatible con OpenAI.

## Del mensaje al calendario

1. El estudiante habilita y guarda los permisos correspondientes en **Configuración → Privacidad del asistente**. El navegador guarda la consulta mediante `adam_add_message` y llama a `adam-chat` con su JWT.
2. La función valida la sesión institucional y consulta los permisos guardados. Las lecturas utilizan la sesión del estudiante y RLS. La clave de servicio reserva el intento con `adam_begin_chat` y guarda la respuesta mediante `adam_save_chat`. Tras un fallo controlado, `adam_release_chat` permite recuperar la misma pregunta. Un intento anterior no puede cerrar el intento que lo reemplazó.
3. Core coordina las etapas que necesita la consulta. La lista de cursos solo necesita Datos. Para priorizar cursos se añade Detector. Un diagnóstico puede terminar tras el Explicador. Un plan completo añade Orientador y Seguimiento. Si falta disponibilidad, el Orientador pide rangos y Core retoma el plan al recibirlos en el mismo hilo.
4. El navegador vuelve a consultar `adam_messages` y muestra `agent_execution` bajo **Ver ejecución de agentes**. El historial anterior y los mensajes sin traza siguen disponibles. La traza registra tiempos medidos, resultado de cada etapa, modelo, intentos y tokens informados por el proveedor. Las etapas que todavía no han ocurrido quedan fuera de la traza.
5. **Revisar y confirmar** muestra la propuesta pendiente. `adam_confirm_chat_change` valida propietario, estado, vigencia y calendario dentro de la transacción. Las confirmaciones repetidas devuelven el mismo estado. Si se ocupa un bloque antes de confirmar, el lote se marca obsoleto sin aplicar cambios parciales.

| Etapa | Entrada | Resultado |
| --- | --- | --- |
| Datos | JWT, alcance y permiso académico | Cursos, calificaciones, asistencia, entregas, exámenes, calendario y recomendaciones autorizadas |
| Detector | Datos académicos autorizados | Prioridades, evidencia y cálculos ponderados, incluido el caso sin notas |
| Explicador | Alias de cursos, opciones y señales de riesgo | Orden y enfoque validados. Core redacta con cifras verificadas |
| Orientador | Rangos declarados y calendario, con bloques calculados por reglas | Curso y actividad por bloque válido. Una hora de ocupación por evento registrado |
| Seguimiento | Bloques aprobables | Propuesta de tareas y eventos pendiente de confirmación |

La interfaz de React delega las consultas y el guardado al controlador de chat. El puerto `AcademicDataPort` permite ejecutar las mismas etapas contra Supabase o datos sintéticos. El repositorio académico centraliza la suscripción a cambios en cursos y notas. El proveedor de estado recarga sus datos al recibir un evento, y Calificaciones y Progreso calculan sus vistas a partir de esa recarga. Core consulta las calificaciones vigentes en cada turno y guarda el curso al que se refiere la respuesta para resolver preguntas como «¿y si saco 15?». [Controlador](../supabase/functions/adam-chat/handler.ts) · [Puerto](../supabase/functions/adam-chat/agent-data.ts) · [Repositorio](../src/academic/repository.ts)

El Explicador y el Orientador usan contratos y llamadas independientes. El modelo elige entre opciones acotadas. Las reglas conservan la disponibilidad, el peso de cada nota y la duración de los bloques. El backend puede probar un segundo candidato configurado ante errores recuperables. Ante una decisión inválida o una ruta no disponible, puede completar el diagnóstico o plan con reglas y dejar constancia en la traza. [Orquestación](../supabase/functions/adam-chat/agent-orchestrator.ts) · [Adaptador de inferencia](../supabase/functions/adam-chat/agent-inference.ts) · [Visor](../src/academic/agent-execution-details.tsx)

## Demostración local

Con Node.js 24, Deno y un servidor de inferencia compatible, configura `.env.local` y `.env.adam-chat.local` siguiendo la guía del asistente. El entorno validado usó llama.cpp y Qwen2.5 0.5B Instruct Q4_K_M en el puerto 11515. El alias que devuelve `/v1/models` debe coincidir con `ADAM_AI_MODEL`. La credencial del proveedor y la clave de servicio pertenecen al archivo del backend. [Guía de configuración](ASISTENTE-IA.md#desarrollo-local-con-supabase-alojado) · [Modelo Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF)

Ejemplo de arranque de llama.cpp desde la raíz del proyecto. El archivo de clave local debe coincidir con `ADAM_AI_API_KEY`. Ajusta la ruta del GGUF si lo guardaste con otro nombre.

```powershell
llama-server --model .local-models/qa-runtime/qwen.gguf --alias qwen2.5-0.5b-instruct-q4_k_m --host 127.0.0.1 --port 11515 --api-key-file .local-models/llama-api-key.txt
```

```sh
npm ci
npm run dev:assistant
```

En otra terminal, ejecuta `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`. Entra como estudiante de prueba, habilita el contexto académico y escribe «Crea un plan de estudio». Responde con un rango de los próximos siete días. Para que haya dos inferencias, prepara un curso sintético con nota baja y un examen cercano. Abre el visor, revisa el plan y confirma. Recarga la conversación para comprobar la traza y consulta Tareas y Calendario.

## Evidencia del 6 de diciembre de 2026

- `main` (`da49457`) y el punto de partida de `feature/adamia-funcional` (`1c1a999`) compartían el mismo árbol. Se recuperó el visor desde `feature/adamia-multiagente` (`20df3ec`) y se adaptó al historial actual. Se conservaron el padrón, las notas en tiempo real y la recuperación de contraseña.
- `npm test` completó 59 pruebas. Se añadieron regresiones para respuestas ilegibles del proveedor y cruces de calendario que atraviesan medianoche. Las pruebas SQL aplicaron la migración nueva en PGlite. `npm run build` y la comprobación de tipos de las tres funciones con Deno 2.9.6 terminaron correctamente.
- La auditoría con cuatro cuentas sintéticas en Supabase verificó autenticación por contraseña, separación entre estudiantes y docentes, rechazo de acceso a mensajes ajenos, propuesta pendiente sin escrituras, confirmación concurrente sin duplicados, tarea y evento persistidos, alertas y seguimiento. Las cuatro cuentas se eliminaron al terminar. [Prueba en Supabase](../tests/live-delivery.mjs)
- La ejecución local con Qwen produjo tres planes con decisiones válidas en ambos subagentes. Supabase guardó los intentos por separado. En la primera auditoría, el Explicador informó 141–142 tokens por llamada y el Orientador 149. Con sesiones reales en Chrome se recorrieron ambos portales publicados, se recargó un seguimiento docente y se volvió a abrir una traza local a 1440, 768 y 390 px. La suite de navegador con datos de prueba cubre también el acceso por código y la recuperación de contraseña.
- GitHub Actions reportó éxito en los últimos commits remotos verificados de `main` y `feature/adamia-funcional`. Las comprobaciones sobre los commits nuevos se ejecutaron en local. El paquete de 918,17 kB de la vista 3D pasó a 175,07 kB de escena, 365,22 kB del renderizador y 383,44 kB del núcleo de Three.js. Los tres sólo se solicitan al abrir la vista 3D. [GitHub Actions de main](https://github.com/202111365-alt/AdamIA/actions/runs/47609756697) · [GitHub Actions de la rama funcional](https://github.com/202111365-alt/AdamIA/actions/runs/47605616043)

| Escenario de la primera auditoría | Muestras | p95 de Edge (ms) | p95 de Core (ms) |
| --- | ---: | ---: | ---: |
| Supabase alojado, solicitar disponibilidad | 1 | 2644,38 | 789,89 |
| Supabase alojado, plan con evento que ocupa parte del rango | 1 | 2749,89 | 856,91 |
| Supabase alojado, diagnóstico con reglas | 5 | 1365,17 | 542,00 |
| Edge local, plan con dos inferencias reales y persistencia en Supabase | 3 | 3741,59 | 2698,97 |

El p95 se calcula por rango más próximo. La columna Edge mide desde el envío a la función hasta su respuesta. Core mide el trabajo registrado en la traza. Con una muestra se informa esa observación y con tres o cinco muestras el p95 coincide con el máximo. Estas cifras describen el entorno de prueba y no estiman latencia bajo carga. La segunda ejecución, que incluyó navegador, midió 3484,31 ms de Edge y 2700,67 ms de Core para el plan con dos inferencias.

Para repetir la auditoría, activa `ADAM_QA_ALLOW_HOSTED_FIXTURES=true` y ejecuta `node --env-file=.env.local --env-file=.env.adam-chat.local tests/live-delivery.mjs`. Activa `ADAM_QA_LOCAL_INFERENCE=true` para incluir el modelo local. Si también activas `ADAM_QA_BROWSER=true`, inicia Vite y usa un Chromium instalado para recorrer el sitio y volver a abrir la traza. La prueba usa datos sintéticos y elimina las cuentas que crea.

## Vercel y límites de esta entrega

- `https://adamia.vercel.app` respondió por HTTPS en las rutas estudiantil y docente. El manifiesto y el service worker respondieron con sus tipos y encabezados esperados. Los endpoints alojados aceptaron el origen publicado. El frontend de producción usa la URL HTTPS y la clave publicable de Supabase. Las redirecciones a servicios del equipo se habilitan únicamente en modo desarrollo. [Vite en Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Secretos de Supabase](https://supabase.com/docs/guides/functions/secrets)
- La instalación actual de Vercel anuncia IA en modo presentación. La API alojada ejecutó el planificador por reglas. La inferencia académica con contexto autorizado se verificó con la función local y Qwen. La publicación de los commits y la aplicación de `20261206061053_adam_horarios_sin_cruces_nocturnos.sql` quedan pendientes por decisión del usuario.
- La entrega de Semana 13 encontrada en Drive propone prácticas de opción múltiple con Generador y Evaluador. El alcance pedido para este cierre corresponde al diagnóstico y planificador de cinco etapas del repositorio. La presentación final no estaba disponible entre los archivos encontrados. [Presentación de Semana 13](https://drive.google.com/file/d/1PsjOE06zCxvzZ_VipvtImmO0f1X1UvgX/view)
