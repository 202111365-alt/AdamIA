import type { ModelAttempt } from '../../../src/academic/agent-execution.ts';
import type { GenerationOptions, Provider } from './provider.ts';
import { generateRouted } from './routing.ts';

export type AgentModel = (instruction: string, context: object, schema: Record<string, unknown>, accepts?: (value: unknown) => boolean) => Promise<ModelDecision>;
export type ModelDecision = { output: unknown; attempts: ModelAttempt[] };

export function createAgentModel(providers: Provider[], options: Pick<GenerationOptions, 'send' | 'signal'> = {}): AgentModel | undefined {
  if (!providers.length) return undefined;
  const route = providers.slice(0, 2).map(provider => ({ ...provider, maxTokens: Math.min(provider.maxTokens ?? 512, 512),
    temperature: 0, effort: 'low' as const }));
  return async (instruction, context, schema, accepts) => {
    const attempts: ModelAttempt[] = [];
    try {
      const response = await generateRouted(route, instruction, [{ role: 'user', content: JSON.stringify(context) }], undefined,
        7000, schema, { ...options, onAttempt: attempt => attempts.push(attempt),
          ...(accepts && { accept: value => accepts(JSON.parse(value)) }) });
      const output: unknown = JSON.parse(response);
      return { output, attempts };
    } catch {
      return { output: null, attempts };
    }
  };
}

export function rejectedDecision(attempts: ModelAttempt[]) {
  return attempts.map((attempt): ModelAttempt => attempt.status === 'completed'
    ? { ...attempt, status: 'rejected', issue: 'invalid_output' } : attempt);
}

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
