import { generate, ProviderError, resolveProvider, type Attachment, type GenerationOptions, type GenerationUsage, type Provider, type Turn } from './provider.ts';
import type { ModelAttempt, ModelIssue } from '../../../src/academic/agent-execution.ts';

type Env = (name: string) => string | undefined;
type RequestProfile = { text: string; actions?: boolean; files?: number; privateInput?: boolean; images?: boolean; preferGemini?: boolean };
type RoutedOptions = GenerationOptions & { onAttempt?: (attempt: ModelAttempt) => void; accept?: (answer: string) => boolean };

export function modelTier({ text, actions, files = 0 }: RequestProfile) {
  const normalized = text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const reasoning = /\b(?:demuestra|demostracion|integral|derivada|ecuacion|autovalores?|matriz|matrices|optimizacion|probabilidad|estadistica|algoritm\w*|depura\w*|complejidad|recursion|recursivo|pseudocodigo|programa\w*|implementa\w*|demuestre|razona\w*)\b|\b(?:paso a paso|varias etapas|analisis profundo|compara los archivos)\b|\x60\x60\x60/.test(normalized);
  const batch = actions && /\b(?:y luego|despues|ademas|y (?:crea|agrega|completa|actualiza|elimina|registra|cambia))\b/.test(normalized);
  const tutoring = /\b(?:resuelve|verifica (?:el resultado|mi solucion)|detecta el error|ejercicio|contraejemplo|induccion|recurrencia|grafo|refactoriz\w*|patrones de diseno)\b/.test(normalized);
  return reasoning || tutoring || batch || files > 1 || (files === 1 && /\b(?:compara|contrasta|analiza|justifica|examina)\b/.test(normalized)) || text.length > 700 ? 'deep' : 'fast';
}

export function hostedModels(env: Env) {
  const kind = env('ADAM_AI_ROUTE_PROVIDER');
  if (kind !== 'groq' && kind !== 'cloudflare') return null;
  const key = kind === 'groq' ? env('ADAM_AI_GROQ_API_KEY') : env('ADAM_AI_CLOUDFLARE_API_TOKEN');
  const candidate = (tier: 'fast' | 'deep') => {
    const model = `${kind === 'groq' ? '' : '@cf/'}openai/gpt-oss-${tier === 'deep' ? '120' : '20'}b`;
    const settings: Record<string, string | undefined> = {
      ADAM_AI_PROVIDER: kind, ADAM_AI_MODEL: model, ADAM_AI_API_KEY: key,
      ADAM_AI_CLOUDFLARE_ACCOUNT_ID: env('ADAM_AI_CLOUDFLARE_ACCOUNT_ID'),
    };
    const configured = resolveProvider(name => settings[name]);
    return configured && { ...configured, effort: tier === 'fast' ? 'low' as const : 'medium' as const, maxTokens: tier === 'fast' ? 1400 : 3200 };
  };
  const fast = candidate('fast');
  const deep = candidate('deep');
  return fast && deep ? { fast, deep, privateInput: env('ADAM_AI_CLOUD_PRIVATE_INPUT') === 'true' } : null;
}

export function modelCandidates(localOrDefault: Provider | null, hosted: ReturnType<typeof hostedModels>, profile: RequestProfile) {
  const cloud = hosted && (!profile.privateInput || hosted.privateInput) && !profile.images ? hosted : null;
  const tier = modelTier(profile);
  const backup = localOrDefault ?? cloud?.[tier === 'deep' ? 'fast' : 'deep'];
  const gemini = profile.preferGemini && localOrDefault?.kind === 'gemini'
    ? { ...localOrDefault, maxTokens: tier === 'deep' ? 3200 : 1400 } : null;
  const candidates = gemini ? [gemini, cloud?.[tier]] : [cloud?.[tier], backup];
  return candidates.filter((item, index, all): item is Provider =>
    Boolean(item && (!profile.images || item.images) && all.findIndex(model => model?.url === item.url && model?.model === item.model) === index));
}

export async function generateRouted(candidates: Provider[], instruction: string, turns: Turn[], attachments?: Attachment[], timeout?: number,
  structured: boolean | Record<string, unknown> = false, options: RoutedOptions = {}) {
  let delivered = false;
  for (const [index, provider] of candidates.entries()) {
    options.signal?.throwIfAborted();
    let started: number | undefined;
    let usage: GenerationUsage | undefined;
    const fragments: string[] = [];
    const streaming = options.onDelta ? { ...options, onDelta: (value: string) => {
      if (options.accept) fragments.push(value);
      else { delivered = true; options.onDelta?.(value); }
    } } : options;
    const trace = (status: ModelAttempt['status'], issue?: ModelIssue) => {
      if (started === undefined) return;
      options.onAttempt?.({ provider: provider.kind, model: usage?.model ?? provider.model,
        durationMs: Math.round((performance.now() - started) * 100) / 100, tokens: usage?.tokens ?? null, status, ...(issue && { issue }) });
    };
    const generation: GenerationOptions = options.onAttempt ? {
      ...streaming,
      send: (input, init) => { started = performance.now(); return (options.send || fetch)(input, init); },
      onUsage: result => { usage = result; options.onUsage?.(result); },
    } : streaming;
    try {
      const answer = await generate(provider, instruction, turns, attachments, timeout, structured, generation);
      if (!answer || answer.length > 12_000) throw new SyntaxError('Respuesta vacía o demasiado larga');
      if (structured) JSON.parse(answer);
      if (options.accept && !options.accept(answer)) {
        trace('rejected', 'invalid_output');
        if (index < candidates.length - 1) continue;
        started = undefined;
        throw new SyntaxError('Respuesta fuera del contrato');
      }
      for (const fragment of fragments) options.onDelta?.(fragment);
      trace('completed');
      return answer;
    } catch (error) {
      trace('failed', error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout'
        : options.signal?.aborted ? 'interrupted' : error instanceof ProviderError && error.status === 429 ? 'rate_limit'
          : error instanceof SyntaxError ? 'invalid_output' : 'provider_error');
      const recoverable = error instanceof ProviderError ? error.status === 429 || error.status >= 500
        : error instanceof TypeError || error instanceof SyntaxError || (error instanceof DOMException && error.name === 'TimeoutError');
      if (delivered || options.signal?.aborted || !recoverable || index === candidates.length - 1) throw error;
    }
  }
  throw new ProviderError(503);
}
