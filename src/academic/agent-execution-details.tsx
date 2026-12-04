import { agentNames, type AgentExecution, type AgentStatus } from './agent-execution';

const state: Record<AgentStatus, string> = { completed: 'Completado', needs_input: 'Requiere información', failed: 'Interrumpido' };
const duration = (milliseconds: number) => `${milliseconds.toLocaleString('es-PE', { maximumFractionDigits: 2 })} ms`;

export function AgentExecutionDetails({ execution }: { execution: AgentExecution }) {
  return <details className="agent-execution">
    <summary>Ver ejecución de agentes</summary>
    <div className="agent-execution-meta">
      <span>{state[execution.status]} · {duration(execution.durationMs)}</span>
      <span>{execution.model ? `Modelo ${execution.model}` : 'Sin llamada a un modelo'}
        {execution.tokens !== null && ` · ${execution.tokens} tokens`}</span>
      <span>ID <code>{execution.id}</code></span>
    </div>
    <ol className="agent-execution-steps">
      {execution.steps.map(step => <li key={step.agent}>
        <strong>{agentNames[step.agent]}</strong><small>{state[step.status]} · {duration(step.durationMs)}</small>
        <p>{step.operation}. {step.input}. {step.output}</p>
        {step.recovery && <small>{step.recovery}</small>}
      </li>)}
    </ol>
  </details>;
}
