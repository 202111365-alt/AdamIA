# AdamIA Core y el planificador académico

AdamIA Core coordina un flujo híbrido de diagnóstico y planificación. Datos, Detección y Seguimiento aplican reglas verificables. El Explicador y el Orientador usan instrucciones y contratos propios con el proveedor de IA existente. PostgreSQL aplica el lote solo después de la confirmación del estudiante. El visor carga la traza medida y guardada con la respuesta. La [auditoría funcional](AUDITORIA-FUNCIONAL.md#cierre-de-la-revisión-multiagente--4-de-diciembre-de-2026) registra la evidencia del cierre.

## Problema y alcance

Un estudiante de la URP necesita relacionar sus notas, entregas y exámenes para decidir qué estudiar y cuándo. AdamIA debe consultar el contexto autorizado, explicar el rendimiento y sus límites, pedir disponibilidad si falta, proponer bloques compatibles con el calendario y registrar tareas y eventos solo tras confirmación. El estudiante debe poder consultar el historial y revisar qué etapas produjeron el resultado.

El estudiante ingresa con correo institucional verificado y administra los datos de sus propios cursos. Los cálculos usan las evaluaciones y ponderaciones registradas en AdamIA. La disponibilidad se limita a los próximos siete días y el sistema conserva los permisos individuales sobre contexto y memoria. El profesor usa un portal independiente para su padrón y sus seguimientos. [Portal docente](PORTAL-DOCENTE.md)

## Demostración

**Preparación.** Usa Node.js 24 para instalar y probar el proyecto. Para ejecutar la aplicación con cuentas autenticadas, prepara un entorno Supabase de demostración con las migraciones de la rama, incluida [la migración de ejecución](../supabase/migrations/20261204000300_adam_ejecucion_agentes.sql). Si la instancia ya tiene versiones registradas manualmente, concilia el historial antes de aplicar cambios. Usa datos sintéticos para la presentación.

```bash
npm ci
npm test
npm run build
```

Configura el frontend y el entorno de servidor siguiendo la [guía local](ASISTENTE-IA.md#desarrollo-local-con-supabase-alojado). Habilita `VITE_ADAM_AI_ENABLED=true` y `VITE_ADAM_AI_LOCAL=true` para este recorrido. Para demostrar las dos inferencias, inicia el proveedor compatible y habilita `ADAM_AI_PRIVATE_INPUT=true` en el servidor. La clave de servidor pertenece al entorno del backend. El servidor local requiere Deno y el proyecto Supabase configurado.

```bash
npm run dev:assistant
```

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

1. Ingresa con tu cuenta institucional y habilita **Usar mi contexto académico y preparar acciones**. Usa un curso de prueba con 8/20 en el 60 % evaluado y una meta de 11/20. AdamIA debe calcular que necesitas 15,5/20 en el 40 % pendiente. Agrega un curso sin notas y una tarea o examen próximo para mostrar cómo distingue los casos.
2. Escribe «Analiza mis calificaciones, identifica los cursos donde tengo dificultades y organiza un horario de estudio para mejorar mi rendimiento».
3. Cuando AdamIA solicite disponibilidad, indica dos fechas o días de los próximos siete días. Usa el formato `lunes 18:00–20:00, miércoles 16:30–18:00`. Agrega de antemano un evento que ocupe parte de uno de los rangos para mostrar cómo se ajusta el plan.
4. Abre **Ver ejecución de agentes** en la respuesta del plan. Muestra las cinco etapas y verifica un intento con decisión válida en el Explicador y otro en el Orientador. El curso con notas bajas y un examen ofrece dos enfoques al Explicador. Cuando hay una única recomendación posible, el Explicador la aplica con reglas sin llamar al modelo. El visor muestra el consumo que informó el proveedor.
5. Comprueba que el plan aún no figura en **Tareas** ni en **Calendario**. Vuelve a la conversación, selecciona **Revisar y confirmar** y aplica el lote. Verifica el evento de estudio y la tarea de repaso. La tarea también genera su vencimiento en el calendario mediante el comportamiento habitual de AdamIA.
6. Para demostrar recuperación, prepara otro horario y agrega manualmente un evento en el intervalo antes de confirmar. El lote queda obsoleto y se puede pedir un horario nuevo.

## Prueba OTP en Supabase alojado

1. Identifica el entorno de pruebas autorizado y un perfil de navegador dedicado a una cuenta institucional de prueba. Comprueba el historial de migraciones, el esquema de propuestas, RLS en mensajes y las firmas de RPC que conserva la migración. Concilia las versiones registradas manualmente antes de aplicar SQL. La migración añade una columna compatible con el historial anterior, valida una restricción y crea un índice que puede bloquear escrituras concurrentes durante su construcción.
2. Aplica las migraciones faltantes en el orden de la [actualización de Supabase](#actualización-segura-de-supabase) y despliega `supabase/functions/adam-chat` con su `deno.json`. Verifica en el catálogo la columna `adam_messages.agent_execution` y la RPC `adam_finish_agent_chat` con ejecución restringida a `service_role`. Comprueba que el historial existente sigue visible y que las propuestas anteriores mantienen su confirmación.
3. Configura el frontend con la URL del proyecto de pruebas, su clave publicable, `VITE_ADAM_AI_ENABLED=true` y `VITE_ADAM_AI_LOCAL=false`. Usa el origen exacto del frontend, `ADAM_AI_CORE_ACTIONS=true`, `ADAM_AI_PRIVATE_INPUT=true` y un proveedor compatible autorizado para los datos sintéticos de la prueba. Verifica que la función alojada anuncie la disponibilidad de agentes y del contexto privado.
4. Solicita el código en **Acceso** e ingrésalo desde el perfil de prueba. Sigue el [recorrido de demostración](#demostración) con registros temporales identificables de esa cuenta. Tras recargar, comprueba que persisten la conversación, ambas inferencias válidas, sus tiempos y sus tokens. Antes de confirmar verifica que el plan aún está pendiente. Después verifica que confirmar el mismo lote de nuevo conserva las mismas tareas y eventos.
5. Edita un curso y una tarea temporales. Verifica los cambios tras recargar y comprueba que el evento de vencimiento sigue la fecha de la tarea. Guarda una nota de estudio temporal y verifica que persiste tras recargar con su permiso de uso. Si se ejercitan recuerdos nombrados de Core, revísalos y confírmalos mediante su propuesta. El cierre de una sesión de prueba debe devolver las rutas privadas a Acceso.
6. Con un docente de prueba autorizado, valida padrón, alerta y seguimiento. Repite la lectura con un docente de otra cuenta y con el estudiante para comprobar el aislamiento. Recarga y verifica que el seguimiento persiste. Comprueba el análisis con reglas y realiza una consulta generativa solo si está habilitada con datos sintéticos autorizados.
7. Guarda la versión de cada función, los resultados y las capturas con datos sintéticos. Registra el resultado del envío y la verificación OTP sin guardar el código ni el token. Elimina los registros temporales identificados en ambos recorridos y comprueba su ausencia.

### Historial del proyecto compartido al 4 de diciembre

El inventario usa las fechas registradas por la aplicación manual. Estas filas vinculan por nombre las versiones del repositorio y las de Supabase. Coteja el catálogo y el SQL aplicado antes de conciliar el historial del destino de pruebas.

| Migración | Repositorio | Supabase compartido |
| --- | --- | --- |
| `adam_qr_identificador` | `20261203000500` | `20261203214701` |
| `adam_reintento_ia` | `20261203000600` | `20261203214707` |
| `adam_chat_contexto` | `20261203000700` | `20261203214714` |
| `adam_memoria_estudio` | `20261203213056` | `20261203214718` |
| `adam_core_acciones` | `20261203223500` | `20261203224231` |
| `adam_chat_privacidad` | `20261203230755` | `20261203231534` |
| `adam_ejecucion_agentes` | `20261204000300` | `20261204184102` |
| `adam_portal_docente` | `20261204000100` | `20261204185320` |
| `adam_docente_ia_limites` | `20261204000200` | `20261204185324` |

Para verificar el resultado en el destino, ejecuta esta consulta de solo lectura. La función de finalización debe estar disponible para `service_role` y restringida para `authenticated` y `anon`.

```sql
with target as (
  select to_regprocedure('public.adam_finish_agent_chat(uuid,uuid,text,boolean,jsonb,jsonb)') as finish_rpc
)
select
  exists (select from information_schema.columns where table_schema = 'public'
    and table_name = 'adam_messages' and column_name = 'agent_execution') as has_trace,
  (select relrowsecurity from pg_class where oid = to_regclass('public.adam_messages')) as messages_rls,
  to_regclass('public.adam_events_owner_date_time') is not null as has_schedule_index,
  finish_rpc is not null as has_finish_rpc,
  has_function_privilege('service_role', finish_rpc, 'EXECUTE') as service_can_finish,
  has_function_privilege('authenticated', finish_rpc, 'EXECUTE') as authenticated_can_finish,
  has_function_privilege('anon', finish_rpc, 'EXECUTE') as anon_can_finish
from target;
```

### Actualización segura de Supabase

1. Confirma la referencia de pruebas, los orígenes permitidos y el mecanismo de respaldo y restauración antes de cambios de esquema. En una base nueva, aplica las 13 migraciones en orden. En una base poblada con historial manual, compara los objetos, permisos y SQL antes de conciliar las versiones. Revisa la previsualización de migraciones pendientes antes de aplicarlas. [Referencia de migraciones de Supabase](https://supabase.com/docs/reference/cli/supabase-db-push)
2. Para actualizar el recorrido estudiantil, `20261204000300` agrega la traza y el índice de calendario. Conserva las firmas de `adam_finish_chat` y `adam_confirm_chat_change`. Programa la creación del índice y la validación de la restricción en una ventana que tolere bloqueos de escritura. Las migraciones docentes tienen su propio orden. `20261204000100` crea el portal, sus políticas y seguimientos. `20261204000200` depende de `adam_teachers` y `adam_private.teacher_id()` para agregar la cuota del asistente docente. [Migraciones SQL](../supabase/migrations/)
3. Después de migrar, consulta el catálogo y verifica RLS, la RPC de cuota docente, las firmas estudiantiles y los permisos de ejecución. Comprueba que una propuesta estudiantil anterior todavía se confirma y que el portal mantiene roles, alertas y seguimientos. Verifica las funciones por separado y activa las opciones generativas después de verificar el acceso. [Activación docente](PORTAL-DOCENTE.md#activar-los-datos-reales-en-supabase)
4. Si falla la verificación, detén la activación de las opciones nuevas. Restaura las versiones anteriores de frontend y Edge según el componente afectado. Conserva la columna, el índice y las tablas nuevas mientras se diagnostica para preservar trazas y seguimientos. Si se requiere revertir datos, usa el respaldo del destino mediante el procedimiento acordado.

## C4 nivel 1 · Contexto

```mermaid
flowchart LR
  Student[Estudiante con correo institucional] -->|Consulta, disponibilidad y confirmación| AdamIA[AdamIA · espacio del estudiante]
  AdamIA -->|Autenticación y datos académicos| Supabase[Supabase]
  AdamIA -->|Consultas generativas autorizadas| Model[Proveedor de IA ya configurado]
```

## C4 nivel 2 · Contenedores y despliegue

```mermaid
flowchart LR
  subgraph Client[Equipo del estudiante o de demostración]
    Browser[Navegador · React y Vite]
    EdgeLocal[Runtime Deno · adam-chat local]
    Llama[Proveedor local existente · inferencia híbrida y conversación]
  end
  subgraph Server[Proyecto Supabase]
    Auth[Supabase Auth y Data API]
    DB[(PostgreSQL · datos, propuestas y trazas)]
    EdgeHosted[Edge Function · modalidad alojada]
  end
  Browser -->|JWT institucional| Auth
  Browser -->|Desarrollo local| EdgeLocal
  Browser -.->|Modalidad alojada| EdgeHosted
  EdgeLocal -->|JWT para lecturas y credencial de servicio para cierre del intento| Auth
  EdgeHosted --> Auth
  Auth --> DB
  EdgeLocal -.->|Inferencia autorizada| Llama
```

El servidor local habilita el recorrido al contar con las credenciales de Supabase. En la modalidad alojada, la función requiere `ADAM_AI_CORE_ACTIONS=true` para habilitarlo. El Explicador y el Orientador usan el proveedor existente cuando lo permiten el consentimiento académico y la configuración de privacidad del servidor. Core puede recurrir a las reglas verificadas si no hay proveedor habilitado o su respuesta falla.

## C4 nivel 3 · Componentes

```mermaid
flowchart TD
  Edge[Entrada adam-chat] --> Orchestrator[AdamIA Core · orquestador]
  Orchestrator --> Data[Datos · puerto de lectura]
  Data --> Repository[Adaptador Supabase con JWT]
  Orchestrator --> Detector[Detector · prioridades]
  Orchestrator --> Explainer[Explicador · resultados y evidencia]
  Orchestrator --> Advisor[Orientador · disponibilidad y calendario]
  Advisor --> Repository
  Explainer --> Inference[Puerto de inferencia · proveedor existente]
  Advisor --> Inference
  Orchestrator --> Followup[Seguimiento · acciones pendientes]
  Followup --> Facade[prepareCore · validación y lote]
  Orchestrator --> Execution[Traza medida por etapa]
  Edge --> Persist[RPC · respuesta, propuesta y traza]
  Persist --> PostgreSQL[(PostgreSQL con RLS)]
  Repository --> PostgreSQL
```

### Contratos y acceso

| Componente | Entrada | Salida | Acceso y recuperación |
| --- | --- | --- | --- |
| Core | Modo, pregunta guardada y curso opcional | Respuesta, propuesta opcional y traza | Verifica procedencia y consentimiento en la entrada. Registra el fallo de la etapa y ofrece una nueva consulta. |
| Datos | Pregunta y curso elegido | Contexto autorizado, notas ponderadas y fechas | Solo lectura con el JWT del estudiante y filtros de propietario. Rechaza inconsistencias del contexto. |
| Detector | Contexto académico | Cursos priorizados, tareas pendientes y exámenes | Opera en memoria. Distingue una nota cero de la falta de notas. |
| Explicador | Diagnóstico y catálogo anónimo de enfoques permitidos | Orden y enfoque por curso, renderizados como un resumen con cifras verificadas | Solo consulta al modelo y selección de enfoques permitidos, sin acceso de escritura. Si falla, Core muestra la explicación calculada. |
| Orientador | Prioridades, rangos de disponibilidad y calendario | Asignaciones de cursos y actividades en hasta cuatro bloques o solicitud de aclaración | El modelo elige dentro de cursos, actividades y bloques precalculados. Los rangos de 24 horas y el mínimo de 25 minutos se validan con reglas. Si falla, Core conserva la asignación calculada. |
| Seguimiento | Bloques calculados y puerto de acciones | Tarea y evento por bloque, pendientes de revisión | Usa `prepareCore`. La escritura exige la confirmación del estudiante y se valida en PostgreSQL. |

### Secuencia de planificación y confirmación

```mermaid
sequenceDiagram
  actor E as Estudiante
  participant A as adam-chat
  participant C as AdamIA Core
  participant M as Proveedor de IA autorizado
  participant P as PostgreSQL
  E->>A: Solicitud y disponibilidad
  A->>P: Verificar mensaje y consentimiento, reservar intento
  A->>C: Coordinar planificación
  C->>P: Datos y calendario mediante JWT
  C->>C: Detectar riesgos, calcular bloques y validar decisiones
  C->>M: Enviar opciones autorizadas por etapa
  M-->>C: Devolver selección y consumo disponible
  C-->>A: Respuesta con traza y lote opcional
  A->>P: Guardar respuesta, traza y propuesta en una transacción
  A-->>E: Mostrar respuesta, ejecución y propuesta
  E->>P: Confirmar propuesta con JWT
  P->>P: Bloquear, revisar disponibilidad y aplicar lote
  P-->>E: Estado aplicado u obsoleto
```

## Decisiones arquitectónicas

| ADR | Decisión | Consecuencia y evidencia |
| --- | --- | --- |
| ADR-01 · Orquestación explícita | Separar los agentes por responsabilidades y coordinarlos con el patrón Orchestrator. | El módulo `agent-orchestrator.ts` delega mediante contratos tipados y mide cada etapa. Las pruebas verifican el orden, los resultados y la recuperación. |
| ADR-02 · Planificación híbrida | Calcular notas y bloques con reglas. Delegar el enfoque de la explicación y la asignación de actividades a inferencias independientes con contratos JSON. | Core valida identificadores y opciones, y renderiza las cifras desde los cálculos verificados. Los agentes de IA carecen de herramientas de escritura. Una salida inválida restaura el recorrido determinista. |
| ADR-03 · Patrón Facade para acciones | Usar `prepareCore` y la confirmación que ya emplea el asistente. | Conserva permisos, transacciones y estados. La confirmación del plan revisa el consentimiento, la fecha y el calendario. El bloqueo por cuenta serializa confirmaciones de planes. |
| ADR-04 · Trazas vinculadas a la respuesta | Conservar metadatos acotados en `adam_messages` y reutilizar RLS. | Guardado atómico junto con la propuesta. Cada llamada registra modelo, proveedor, duración, estado y consumo informado. El visor indica los intentos rechazados y las recuperaciones. |
| ADR-05 · Puertos, adaptadores y Strategy | Mantener el puerto académico en `agent-data.ts`. Mantener `provider.ts` y `routing.ts` para inferencia y selección de modelos de las consultas generativas. | El dominio se prueba con un repositorio simulado. La aplicación conserva el repositorio frontend y las capas de presentación, casos de uso e infraestructura. |

El procesamiento de adjuntos conserva la canalización de validación, extracción y respuesta existente en `input.ts` y `documents.ts`. Los agentes permanecen como módulos del mismo backend y comparten sus contratos. Cada uno puede cambiarse y probarse sin desplegar un servicio separado.

| Alternativa evaluada | Ventaja | Límite para AdamIA |
| --- | --- | --- |
| Una llamada generativa para todo el flujo | Una única interacción con el proveedor. | Mezclaría cálculos, planificación y texto en una sola salida, con menos evidencia para identificar una decisión incorrecta. |
| Planificación enteramente determinista | Reproducibilidad y cero consumo de inferencia. | La explicación y la asignación de actividades quedarían fijas. Se conserva como recuperación y para decisiones que solo tienen una opción. |
| Un servicio por subagente | Capacidad de desplegar y escalar cada componente por separado. | Requiere que el flujo gestione llamadas adicionales, permisos y fallos distribuidos. Los módulos internos permiten probar y sustituir agentes dentro del backend actual. |
| Coordinación híbrida en un backend | Conserva notas, fechas y confirmaciones bajo reglas, y permite validar y medir cada decisión generativa. | Las inferencias añaden latencia y consumo. Las salidas que incumplen el contrato se descartan y el margen de planificación depende de los datos registrados. |

### Límites operativos

- El contexto de diagnóstico considera hasta 14 cursos, 20 tareas abiertas y 15 exámenes. El cálculo ponderado utiliza todas las notas registradas de los cursos seleccionados.
- El plan examina siete días a partir de mañana, en hora de Lima. Verifica hasta 500 eventos y genera como máximo cuatro pares de tareas y eventos. Los eventos solo guardan hora de inicio, por lo que el plan reserva 60 minutos desde cada inicio registrado. La duración propuesta se muestra en el título del evento.
- La confirmación revalida los eventos que ya existen y serializa lotes de planificación de la misma cuenta. La edición manual posterior sigue disponible.
- El visor mide la orquestación y la duración de cada llamada. Cada subagente admite una llamada y un proveedor alternativo ante fallos de transporte, cuota o tiempo. Cada intento permite hasta 512 tokens de salida y hasta 7 segundos. Una respuesta que incumple el contrato activa las reglas sin otra inferencia. El consumo completo queda sin total si algún intento no informa tokens.
- Los contratos del modelo usan alias numéricos, riesgos, disponibilidad relativa y actividades autorizadas. Los mensajes del usuario, nombres, notas, fechas y datos de cuenta permanecen fuera de esos contratos.

## Escenarios de calidad

| Atributo | Estímulo y contexto | Respuesta esperada | Medida y evidencia |
| --- | --- | --- | --- |
| Seguridad | Una segunda cuenta consulta una traza o intenta confirmar la propuesta ajena. El navegador también puede enviar permisos falsos. | Sin lectura ni cambios ajenos. Los permisos se leen en servidor. | Cero filas ajenas y RPC de confirmación devuelve `missing`. Pruebas de PostgreSQL y entrada HTTP. |
| Modificabilidad | Se sustituye el adaptador por un puerto de datos en memoria. | Los agentes conservan requisitos y formato de salida. | Las pruebas importan módulos del dominio y verifican el puerto y la salida sin depender de un servicio remoto. |
| Confiabilidad | Se confirma dos veces, cambia el calendario o se revoca el consentimiento tras preparar el lote. | Una sola aplicación. Lotes incompatibles quedan obsoletos sin cambios parciales. | Dos confirmaciones del mismo plan conservan una tarea. Cero tareas de los lotes rechazados en PostgreSQL. |
| Rendimiento | Se ejecuta el mismo caso durante 25 muestras con repositorio simulado. Se inyectan fallos del proveedor en las pruebas híbridas. | Resultado consistente con inferencia desactivada. Los intentos de inferencia tienen límite de tiempo y salida. | Objetivo p95 inferior a 500 ms en el ensayo determinista. Hasta dos intentos por agente de IA, con 512 tokens y 7 s por intento. |
| Escalabilidad | La consulta supera el límite de eventos o intenta producir más de cuatro bloques. | El volumen está acotado. El planificador avisa cuando no puede verificar el calendario. | Tope de 500 eventos, cuatro bloques y ocho acciones. Pruebas unitarias y validación de la base. |
| Observabilidad | El calendario devuelve un error durante la elaboración. | La ejecución informa fallo, etapa, duración y recuperación. | Traza sin el mensaje interno del error y sin lote. La prueba de interfaz comprueba reapertura del visor. |

## Matriz de trazabilidad R1–R10

Fuente directa. *Trabajo Final 2026-2*, curso Arquitectura y evolución de Software, archivo `Trabajo final 2026-2  G2.docx`, apartado 6. Los estados indican el alcance de la evidencia disponible para esta versión.

| Código | Requisito oficial | Evidencia | Estado |
| --- | --- | --- | --- |
| R1 | Identificación del problema | [Problema y alcance](#problema-y-alcance) describe usuarios, funciones y restricciones. | Documentado |
| R2 | Agente principal | Core recibe la solicitud, elige diagnóstico o planificación, delega y consolida. [Coordinador](../supabase/functions/adam-chat/agent-orchestrator.ts) | Verificado en pruebas |
| R3 | Subagentes especializados | Explicador y Orientador tienen contratos, decisiones y validación distintos. El modelo real ejecutó ambos. [Contratos](#contratos-y-acceso) · [Resultados](evidencias/subagentes-estabilizacion-2026-12-04.json) | Verificado con inferencia real |
| R4 | Orquestación | Secuencia, transferencia de datos entre etapas y consolidación de resultados y propuestas. [Secuencia](#secuencia-de-planificación-y-confirmación) · [Prueba Edge](../tests/agents-edge.test.mjs) | Verificado con API interceptada |
| R5 | Integración tecnológica | Qwen2.5 por HTTP, puerto de datos Supabase y escrituras PostgreSQL. El proyecto autorizado ya tiene el esquema multiagente. [Inferencia](evidencias/subagentes-estabilizacion-2026-12-04.json) · [Actualización del esquema](AUDITORIA-FUNCIONAL.md#actualización-del-supabase-autorizado) | Componentes y esquema remoto verificados. Recorrido con sesión OTP pendiente |
| R6 | Gestión de errores | Recuperación ante contrato inválido, proveedor indisponible, cuota o tiempo de espera. Límites del plan y rechazo atómico de lotes obsoletos. [Pruebas de agentes](../tests/agents.test.mjs) · [Pruebas SQL](../tests/database.test.mjs) | Verificado en pruebas |
| R7 | Seguridad y control | JWT institucional, validación de entradas, alias y consentimiento, RLS y confirmación humana. La Data API alojada devolvió 401 al consultar trazas como anónimo y restringe la finalización a `service_role`. [Escenarios de calidad](#escenarios-de-calidad) | RLS y permisos remotos verificados. Recorrido con sesión OTP pendiente |
| R8 | Persistencia y trazabilidad | Solicitudes, respuestas, planes, intentos y decisiones se guardan y el visor los recupera. La migración alojada conservó los mensajes anteriores. [Pruebas SQL](../tests/database.test.mjs) · [Actualización del esquema](AUDITORIA-FUNCIONAL.md#actualización-del-supabase-autorizado) | Persistencia verificada localmente e historial remoto conservado. Nueva traza remota pendiente |
| R9 | Pruebas y evaluación | 54 pruebas, escenarios de consistencia y recuperación, métricas de latencia y tokens, y ensayo de migración con restauración previa. [Resultados y alcance](#verificación-y-alcance-de-la-evidencia) | Regresión y ensayo de actualización verificados. Recorrido completo con OTP pendiente |
| R10 | Justificación arquitectónica | C4, contratos, secuencia, decisiones, alternativas y límites. [Decisiones arquitectónicas](#decisiones-arquitectónicas) | Documentado |

El apartado 7 presenta ejercicios, verificación de respuestas y retroalimentación como ejemplo de tema de apoyo académico. La propuesta de la semana 13 de AdamIA describía un generador y un evaluador. La versión actual demuestra diagnóstico y planificación con Explicador y Orientador. Queda por confirmar con el docente si el alcance de la propuesta aprobada exige también el recorrido de ejercicios.

## Verificación y alcance de la evidencia

- `npm test` pasó 54 pruebas de lógica, inferencia con respuestas interceptadas de los proveedores, SQL real en PGlite y entrada Edge en Node con la API de Supabase interceptada. El ensayo de 25 planes con repositorio simulado mide la orquestación determinista.
- `npm run build` compila TypeScript para el frontend y genera la distribución de Vite.
- `tests/playwright-chat.mjs` ejecuta Chromium a 1440, 768 y 390 px con Supabase interceptado. Comprueba adjuntos, privacidad, disponibilidad, confirmación y persistencia del visor, tanto con llamadas registradas como sin ellas.
- Deno comprobó las entradas alojada y local con el mapa de importación de la función. PGlite aplicó `20261204000300` a una base poblada, conservó las filas y una propuesta anterior, y comprobó el aislamiento y la persistencia de intentos híbridos.
- Qwen2.5 1.5B en llama.cpp produjo 21 decisiones válidas en 12 ejecuciones con datos sintéticos. El proveedor informó 3620 tokens. Repite el ensayo con `node --env-file=.env.adam-chat.local tests/live-agents-model.mjs` y el proveedor compatible activo en el bucle local. [Resultados por escenario e intento](evidencias/subagentes-2026-12-04.json)
- La regresión de `tests/playwright.mjs` recorrió diez rutas a 1440, 768, 390 y 320 px con Supabase interceptado y sin errores de consola.
- La comparación visual de esta revisión repitió las cinco pantallas de la auditoría. Catorce de las quince combinaciones fueron idénticas. La diferencia restante fue de 17 píxeles en la ilustración de Inicio a 1440 px. El visor conserva sus estilos y agrega el detalle de cada intento.
- La migración se aplicó en el proyecto autorizado. La prueba integral depende de que la cuenta institucional complete el OTP en el perfil de pruebas.

## Auditoría de entrega

La revisión del 3 de diciembre de 2026 tomó como base visual `04c736c` y como versión auditada `6a78c2d`. Los hallazgos de agentes y Supabase incluyen el estado comprobado el 4 de diciembre.

| Área | Evidencia verificada | Resultado |
| --- | --- | --- |
| Agentes | `6a78c2d` ejecutaba cinco etapas con reglas. Desde `824b689`, el Explicador y el Orientador solicitan inferencias independientes y Core registra las decisiones y recuperaciones. | Inferencia real verificada con Qwen2.5 1.5B y cotejada con R2–R4. [Auditoría funcional](AUDITORIA-FUNCIONAL.md#calidad-y-consistencia-con-el-modelo-real) |
| Requisitos académicos | Se cotejaron los requisitos mínimos con el apartado 6 del trabajo final. | La matriz registra la evidencia y el alcance de la verificación. Queda por confirmar el alcance temático aprobado para la demostración. [Matriz oficial](#matriz-de-trazabilidad-r1r10) |
| Supabase alojado | El inventario previo registró `adam-chat` v2 y la ausencia de `adam_finish_agent_chat` y `adam_messages.agent_execution`. | La actualización del esquema estudiantil se registró como `20261204184102`. [Evidencia de la actualización](AUDITORIA-FUNCIONAL.md#actualización-del-supabase-autorizado) |
| Diseño original | Comparación en Chromium de Inicio, Cursos, Calendario, Configuración y Asistente, a 1440, 768 y 390 px. Se usaron los mismos datos, tema, fecha y fuentes, con animaciones reducidas y la barra de desplazamiento nativa oculta para la comparación. | 14 de 15 comparaciones idénticas píxel a píxel. En Inicio a 1440 px, 7 píxeles de la ilustración variaron una unidad de intensidad RGB. El visor de ejecución y los estados del planificador son los añadidos del Asistente en la rama auditada. |

### Comprobación de patrones en el código

| Patrón | Ubicación y uso observado |
| --- | --- |
| Orchestrator | [`coordinateAcademicAgents`](../supabase/functions/adam-chat/agent-orchestrator.ts#L14) decide el recorrido de diagnóstico o planificación, delega etapas y consolida la respuesta y la traza. |
| Puerto y adaptador | [`AcademicDataPort` y `academicDataPort`](../supabase/functions/adam-chat/agent-data.ts#L7) separan el contrato de lectura académica de las consultas a Supabase. Las pruebas sustituyen el puerto. |
| Adapter de inferencia | [`provider.ts`](../supabase/functions/adam-chat/provider.ts#L63) traduce el contrato común de generación a las peticiones de cada tipo de proveedor. |
| Strategy de enrutamiento | [`routing.ts`](../supabase/functions/adam-chat/routing.ts#L31) selecciona candidatos según la consulta y los permisos. `generateRouted` aplica la política de recuperación antes de mostrar la respuesta. |
| Repository | [`repository.ts`](../src/academic/repository.ts#L58) concentra consultas y persistencia académica para el frontend. |
| Facade de acciones | [`prepareCore`](../supabase/functions/adam-chat/core.ts#L203) valida acciones, comprueba propietarios y devuelve un lote para confirmar mediante [`adam_confirm_chat_change`](../supabase/migrations/20261204000300_adam_ejecucion_agentes.sql#L77). |
| Capas y canalización | [`Assistant`](../src/pages.tsx#L292) presenta la interacción. [`handleAdamChat`](../supabase/functions/adam-chat/handler.ts#L24) autentica y coordina. [`input.ts`](../supabase/functions/adam-chat/input.ts#L53) y [`documents.ts`](../supabase/functions/adam-chat/documents.ts#L8) validan y procesan adjuntos en el recorrido generativo. |
