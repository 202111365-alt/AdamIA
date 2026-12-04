import { agentNames, type AgentExecution, type AgentStatus, type ModelIssue } from './agent-execution';

const state: Record<AgentStatus, string> = { completed: 'Completado', needs_input: 'Requiere información', failed: 'Interrumpido' };
const duration = (milliseconds: number) => `${milliseconds.toLocaleString('es-PE', { maximumFractionDigits: 2 })} ms`;
const issues: Record<ModelIssue, string> = { timeout: 'Tiempo de espera agotado', rate_limit: 'Límite del proveedor',
  provider_error: 'Error del proveedor', invalid_output: 'Respuesta fuera del contrato', interrupted: 'Solicitud interrumpida' };

export function AgentExecutionDetails({ execution }: { execution: AgentExecution }) {
  return <details className="agent-execution">
    <summary>Ver ejecución de agentes</summary>
    <div className="agent-execution-meta">
      <span>{state[execution.status]} · {duration(execution.durationMs)}</span>
      <span>{execution.model ? `Modelo ${execution.model}` : 'Sin llamada a un modelo'}
        {execution.tokens !== null ? ` · ${execution.tokens} tokens` : execution.model && ' · consumo total no disponible'}</span>
      <span>ID <code>{execution.id}</code></span>
    </div>
    <ol className="agent-execution-steps">
      {execution.steps.map(step => <li key={step.agent}>
        <strong>{agentNames[step.agent]}</strong><small>{state[step.status]} · {duration(step.durationMs)}</small>
        <p>{step.operation}. {step.input}. {step.output}</p>
        {step.modelAttempts?.map((attempt, index) => <small key={index}>
          {attempt.model} · {attempt.provider} · {duration(attempt.durationMs)} · {attempt.tokens === null ? 'consumo no informado' : `${attempt.tokens} tokens`}
          {' · '}{attempt.issue ? issues[attempt.issue] : 'Decisión válida'}
        </small>)}
        {step.recovery && <small>{step.recovery}</small>}
      </li>)}
    </ol>
  </details>;
}
