export const agentNames = {
  core: 'AdamIA Core', data: 'Agente de datos', detector: 'Agente detector',
  explainer: 'Agente explicador', advisor: 'Agente orientador', followup: 'Agente de seguimiento',
} as const;

export type AgentId = keyof typeof agentNames;
export type AgentStatus = 'completed' | 'needs_input' | 'failed';
export type ModelIssue = 'timeout' | 'rate_limit' | 'provider_error' | 'invalid_output' | 'interrupted';
export type ChatContextPermission = 'academic' | 'history' | 'study' | 'files';

export interface ModelAttempt {
  provider: string;
  model: string;
  durationMs: number;
  tokens: number | null;
  status: 'completed' | 'failed' | 'rejected';
  issue?: ModelIssue;
}

export interface AgentStep {
  agent: AgentId;
  operation: string;
  status: AgentStatus;
  durationMs: number;
  input: string;
  output: string;
  recovery?: string;
  modelAttempts?: ModelAttempt[];
}

export interface AgentExecution {
  id: string;
  status: AgentStatus;
  durationMs: number;
  model: string | null;
  tokens: number | null;
  steps: AgentStep[];
  academicFocus?: string;
  contextPermissions?: ChatContextPermission[];
}
