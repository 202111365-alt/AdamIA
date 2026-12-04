# AdamIA Core y el planificador académico

AdamIA Core coordina cinco agentes especializados en las consultas de diagnóstico y planificación. El recorrido lee datos autorizados, explica las prioridades, calcula un horario y prepara un lote. PostgreSQL aplica el lote solo después de la confirmación del estudiante. El visor carga la traza medida y guardada con la respuesta.

## Demostración

**Preparación.** Usa Node.js 24 para instalar y probar el proyecto. Para ejecutar la aplicación con cuentas autenticadas, prepara un entorno Supabase de demostración con las migraciones de la rama, incluida [la migración de ejecución](../supabase/migrations/20261204000300_adam_ejecucion_agentes.sql). Si la instancia ya tiene versiones registradas manualmente, concilia el historial antes de aplicar cambios. Usa datos sintéticos para la presentación.

```bash
npm ci
npm test
npm run build
```

Configura el frontend y el entorno de servidor siguiendo la [guía local](ASISTENTE-IA.md#desarrollo-local-con-supabase-alojado). Habilita `VITE_ADAM_AI_ENABLED=true` y `VITE_ADAM_AI_LOCAL=true` para este recorrido. La clave de servidor pertenece al entorno del backend. El servidor local requiere Deno y el proyecto Supabase configurado.

```bash
npm run dev:assistant
```

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

1. Ingresa con tu cuenta institucional y habilita **Usar mi contexto académico y preparar acciones**. Usa un curso de prueba con 8/20 en el 60 % evaluado y una meta de 11/20. AdamIA debe calcular que necesitas 15,5/20 en el 40 % pendiente. Agrega un curso sin notas y una tarea o examen próximo para mostrar cómo distingue los casos.
2. Escribe «Analiza mis calificaciones, identifica los cursos donde tengo dificultades y organiza un horario de estudio para mejorar mi rendimiento».
3. Cuando AdamIA solicite disponibilidad, indica dos fechas o días de los próximos siete días. Usa el formato `lunes 18:00–20:00, miércoles 16:30–18:00`. Agrega de antemano un evento que ocupe parte de uno de los rangos para mostrar cómo se ajusta el plan.
4. Abre **Ver ejecución de agentes** en la respuesta. Muestra los cinco agentes, el tiempo medido, el identificador y los cero tokens de este recorrido determinista.
5. Comprueba que el plan aún no figura en **Tareas** ni en **Calendario**. Vuelve a la conversación, selecciona **Revisar y confirmar** y aplica el lote. Verifica el evento de estudio y la tarea de repaso. La tarea también genera su vencimiento en el calendario mediante el comportamiento habitual de AdamIA.
6. Para demostrar recuperación, prepara otro horario y agrega manualmente un evento en el intervalo antes de confirmar. El lote queda obsoleto y se puede pedir un horario nuevo.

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
    Llama[Proveedor local existente · opcional para el planificador]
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
  EdgeLocal -.->|Consultas generativas| Llama
```

El servidor local habilita el recorrido al contar con las credenciales de Supabase. En la modalidad alojada, la función requiere `ADAM_AI_CORE_ACTIONS=true` para habilitarlo. La generación de texto de otras consultas usa el proveedor existente. Planificación y diagnóstico deterministas pueden funcionar aunque ese proveedor esté apagado.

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
| Explicador | Diagnóstico y contexto | Resumen de promedios, metas y fechas | Opera en memoria y utiliza los cálculos de Core. |
| Orientador | Prioridades, rangos de disponibilidad y calendario | Hasta cuatro bloques o solicitud de aclaración | Solo lectura del calendario en el horizonte. Exige rangos de 24 horas y bloques de al menos 25 minutos. |
| Seguimiento | Bloques calculados y puerto de acciones | Tarea y evento por bloque, pendientes de revisión | Usa `prepareCore`. La escritura exige la confirmación del estudiante y se valida en PostgreSQL. |

### Secuencia de planificación y confirmación

```mermaid
sequenceDiagram
  actor E as Estudiante
  participant A as adam-chat
  participant C as AdamIA Core
  participant P as PostgreSQL
  E->>A: Solicitud y disponibilidad
  A->>P: Verificar mensaje y consentimiento, reservar intento
  A->>C: Coordinar planificación
  C->>P: Datos y calendario mediante JWT
  C->>C: Detectar, explicar, orientar y preparar seguimiento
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
| ADR-02 · Planificación determinista | Calcular con las notas y fechas de Core. Tratar la disponibilidad como un dato explícito del estudiante. | Cero tokens de inferencia para el planificador. Cuando faltan rangos, el flujo solicita aclaración. Los rangos ambiguos, excluidos o fuera del horizonte se descartan. |
| ADR-03 · Patrón Facade para acciones | Usar `prepareCore` y la confirmación que ya emplea el asistente. | Conserva permisos, transacciones y estados. La confirmación del plan revisa el consentimiento, la fecha y el calendario. El bloqueo por cuenta serializa confirmaciones de planes. |
| ADR-04 · Trazas vinculadas a la respuesta | Conservar metadatos acotados en `adam_messages` y reutilizar RLS. | Guardado atómico junto con la propuesta. La comunicación incluye cantidades, estados, duración, recuperación e ID. El usuario puede volver a abrir el visor tras recargar. |
| ADR-05 · Puertos, adaptadores y Strategy | Mantener el puerto académico en `agent-data.ts`. Mantener `provider.ts` y `routing.ts` para inferencia y selección de modelos de las consultas generativas. | El dominio se prueba con un repositorio simulado. La aplicación conserva el repositorio frontend y las capas de presentación, casos de uso e infraestructura. |

El procesamiento de adjuntos conserva la canalización de validación, extracción y respuesta existente en `input.ts` y `documents.ts`. Los agentes permanecen como módulos del mismo backend y comparten sus contratos. Cada uno puede cambiarse y probarse sin desplegar un servicio separado.

### Límites operativos

- El contexto de diagnóstico considera hasta 14 cursos, 20 tareas abiertas y 15 exámenes. El cálculo ponderado utiliza todas las notas registradas de los cursos seleccionados.
- El plan examina siete días a partir de mañana, en hora de Lima. Verifica hasta 500 eventos y genera como máximo cuatro pares de tareas y eventos. Los eventos solo guardan hora de inicio, por lo que el plan reserva 60 minutos desde cada inicio registrado. La duración propuesta se muestra en el título del evento.
- La confirmación revalida los eventos que ya existen y serializa lotes de planificación de la misma cuenta. La edición manual posterior sigue disponible.
- El tiempo del visor abarca la orquestación en el backend, no el inicio de sesión ni el guardado final. Para análisis con modelos externos, las métricas de tokens dependen del proveedor. El visor de esta entrega corresponde a las rutas multiagente de diagnóstico y planificación.

## Escenarios de calidad

| Atributo | Estímulo y contexto | Respuesta esperada | Medida y evidencia |
| --- | --- | --- | --- |
| Seguridad | Una segunda cuenta consulta una traza o intenta confirmar la propuesta ajena. El navegador también puede enviar permisos falsos. | Sin lectura ni cambios ajenos. Los permisos se leen en servidor. | Cero filas ajenas y RPC de confirmación devuelve `missing`. Pruebas de PostgreSQL y entrada HTTP. |
| Modificabilidad | Se sustituye el adaptador por un puerto de datos en memoria. | Los agentes conservan requisitos y formato de salida. | Las pruebas importan módulos del dominio y verifican el puerto y la salida sin depender de un servicio remoto. |
| Confiabilidad | Se confirma dos veces, cambia el calendario o se revoca el consentimiento tras preparar el lote. | Una sola aplicación. Lotes incompatibles quedan obsoletos sin cambios parciales. | Dos confirmaciones del mismo plan conservan una tarea. Cero tareas de los lotes rechazados en PostgreSQL. |
| Rendimiento | Se ejecuta el mismo caso durante 25 muestras con repositorio simulado. | Resultado consistente con inferencia desactivada. | Objetivo p95 inferior a 500 ms para ese ensayo y 0 tokens por ejecución. La prueba imprime el p95. |
| Escalabilidad | La consulta supera el límite de eventos o intenta producir más de cuatro bloques. | El volumen está acotado. El planificador avisa cuando no puede verificar el calendario. | Tope de 500 eventos, cuatro bloques y ocho acciones. Pruebas unitarias y validación de la base. |
| Observabilidad | El calendario devuelve un error durante la elaboración. | La ejecución informa fallo, etapa, duración y recuperación. | Traza sin el mensaje interno del error y sin lote. La prueba de interfaz comprueba reapertura del visor. |

## Matriz de trazabilidad R1–R10

La consigna compartida menciona R1–R10 sin definirlos. Esta correspondencia usa las prioridades del encargo y queda pendiente de cotejar con la rúbrica oficial.

| Código provisional | Criterio del encargo | Evidencia |
| --- | --- | --- |
| R1 | Conservar la aplicación del estudiante | Regresión de compositor, privacidad e interfaz en `tests/playwright-chat.mjs`. |
| R2 | Coordinar agentes con responsabilidades y contratos | `agent-orchestrator.ts` y módulos especializados. |
| R3 | Consultar y detectar con datos autorizados | `agent-data.ts`, `agent-detector.ts` y pruebas de aislamiento. |
| R4 | Aplicar patrones de arquitectura con evidencia | C4, ADR y contratos de este documento. |
| R5 | Integrar el planificador académico | Flujo de disponibilidad y bloques sin cruces entre `agent-advisor.ts` y `agent-followup.ts`. |
| R6 | Integrar tareas y calendario con confirmación | `prepareCore`, RPC de confirmación y prueba de PostgreSQL. |
| R7 | Exponer ejecución y métricas reales | Traza persistida y `AgentExecutionDetails`. |
| R8 | Proteger permisos y privacidad | JWT, RLS, consentimiento y revalidación al confirmar. |
| R9 | Demostrar confiabilidad, rendimiento y mantenibilidad | Pruebas de agentes, Edge con API interceptada y escenarios de calidad. |
| R10 | Documentar instalación, arquitectura y límites | README, guía del asistente, C4, ADR y este procedimiento de demostración. |

## Verificación y alcance de la evidencia

- `npm test` pasó 46 pruebas de lógica, inferencia simulada, SQL real en PGlite y entrada Edge en Node con la API de Supabase interceptada. El ensayo de 25 planes con repositorio simulado registró un p95 de 0,5 ms. La medición cubre solo la orquestación.
- `npm run build` compila TypeScript para el frontend y genera la distribución de Vite.
- `tests/playwright-chat.mjs` ejecuta Chromium a 1440, 768 y 390 px con Supabase interceptado. Comprueba la regresión de adjuntos y privacidad, el diálogo de disponibilidad, la revisión explícita y la traza al recargar.
- La regresión de `tests/playwright.mjs` recorrió diez rutas a 1440, 768, 390 y 320 px con Supabase interceptado y sin errores de consola.
- La prueba con una cuenta OTP real y la nueva migración en un entorno alojado queda pendiente. Las integraciones personales con ChatGPT y Claude se reservan para otra entrega.
