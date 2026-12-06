import { agentNames, type AgentExecution, type AgentStatus, type ModelIssue } from './agent-execution';

const states: Record<AgentStatus, string> = {
  completed: 'Completado', needs_input: 'Requiere información', failed: 'Interrumpido',
};
const issues: Record<ModelIssue, string> = {
  timeout: 'Tiempo de espera agotado', rate_limit: 'Límite del proveedor', provider_error: 'Error del proveedor',
  invalid_output: 'Respuesta fuera del contrato', interrupted: 'Solicitud interrumpida',
};
const format = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const duration = (ms: number) => `${format.format(ms)} ms`;
const usage = (tokens: number | null) => tokens === null ? 'Consumo de tokens no informado' : `${format.format(tokens)} tokens`;

export function AgentExecutionDetails({ execution }: { execution: AgentExecution }) {
  const attempted = execution.steps.some(step => step.modelAttempts?.length);
  return <details className="agent-execution">
    <summary>Ver ejecución de agentes</summary>
    <div className="agent-execution-meta">
      <span>{states[execution.status]} · {duration(execution.durationMs)}</span>
      <span>{execution.model ? `${execution.model} · ${usage(execution.tokens)}` : attempted ? 'Sin respuesta válida del modelo' : 'Sin llamada a un modelo'}</span>
      <span>ID <code>{execution.id}</code></span>
    </div>
    <ol className="agent-execution-steps">
      {execution.steps.map((step, index) => <li key={`${step.agent}-${index}`}>
        <strong>{agentNames[step.agent]}</strong>
        <small>{states[step.status]} · {duration(step.durationMs)}</small>
        <p>{step.operation}</p>
        <p><b>Entrada</b> · {step.input}</p>
        <p><b>Resultado</b> · {step.output}</p>
        {step.modelAttempts?.map((attempt, attemptIndex) => <small key={attemptIndex}>
          {attempt.model} · {attempt.provider} · {duration(attempt.durationMs)} · {usage(attempt.tokens)}
          {' · '}{attempt.issue ? issues[attempt.issue] : attempt.status === 'completed' ? 'Salida aceptada' : 'Intento sin salida válida'}
        </small>)}
        {step.recovery && <small>{step.recovery}</small>}
      </li>)}
    </ol>
  </details>;
}
