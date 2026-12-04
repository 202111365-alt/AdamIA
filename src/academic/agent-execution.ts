export const agentNames = {
  core: 'AdamIA Core', data: 'Agente de datos', detector: 'Agente detector',
  explainer: 'Agente explicador', advisor: 'Agente orientador', followup: 'Agente de seguimiento',
} as const;

export type AgentId = keyof typeof agentNames;
export type AgentStatus = 'completed' | 'needs_input' | 'failed';

export interface AgentStep {
  agent: AgentId;
  operation: string;
  status: AgentStatus;
  durationMs: number;
  input: string;
  output: string;
  recovery?: string;
}

export interface AgentExecution {
  id: string;
  status: AgentStatus;
  durationMs: number;
  model: string | null;
  tokens: number | null;
  steps: AgentStep[];
}
