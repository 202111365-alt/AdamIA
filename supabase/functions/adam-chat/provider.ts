import { chatEvents } from '../../../src/academic/chat-events.ts';

export type Turn = { role: 'user' | 'assistant'; content: string };
export type Attachment = { mimeType: string; data: string };
export type Provider = { kind: 'gemini' | 'compatible' | 'cloudflare' | 'groq'; model: string; url: string; key?: string; images: boolean; temperature?: number; effort?: 'low' | 'medium'; maxTokens?: number };
export type GenerationUsage = { model?: string; tokens: number | null };
export type GenerationOptions = { onDelta?: (value: string) => void; onUsage?: (usage: GenerationUsage) => void; signal?: AbortSignal; send?: typeof fetch };

function usageTokens(total: unknown, input: unknown, output: unknown) {
  const valid = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  if (valid(total)) return total;
  return valid(input) && valid(output) && valid(input + output) ? input + output : null;
}

function reportedModel(value: unknown) {
  return typeof value === 'string' && /^[\w@./:-]{1,120}$/.test(value) ? value : undefined;
}

export function resolveProvider(env: (name: string) => string | undefined): Provider | null {
  const kind = env('ADAM_AI_PROVIDER');
  const model = env('ADAM_AI_MODEL');
  const key = env('ADAM_AI_API_KEY');
  if (kind === 'groq') {
    const selected = model || 'openai/gpt-oss-20b';
    if (!key || !/^openai\/gpt-oss-(?:20|120)b$/.test(selected)) return null;
    return { kind, model: selected, key, images: false, url: 'https://api.groq.com/openai/v1/chat/completions' };
  }
  if (kind === 'cloudflare') {
    const account = env('ADAM_AI_CLOUDFLARE_ACCOUNT_ID');
    const selected = model || '@cf/google/gemma-4-26b-a4b-it';
    if (!key || !account || !/^[a-f0-9]{32}$/i.test(account) || !/^@cf\/[\w-]+\/[\w.-]+$/.test(selected)) return null;
    return { kind, model: selected, key, images: model ? env('ADAM_AI_IMAGES') === 'true' : true,
      url: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions` };
  }
  if (!model || !/^[\w./:-]{1,120}$/.test(model)) return null;
  if (kind === 'gemini' && key && /^[\w.-]+$/.test(model)) {
    return { kind, model, key, url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, images: true };
  }
  if (kind !== 'compatible') return null;
  try {
    const url = new URL(env('ADAM_AI_BASE_URL') || '');
    const local = env('ADAM_AI_ALLOW_LOCALHOST') === 'true' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) return null;
    return { kind, model, key, images: env('ADAM_AI_IMAGES') === 'true', url: `${url.href.replace(/\/$/, '')}/chat/completions`,
      ...(local && { temperature: 0 }) };
  } catch {
    return null;
  }
}

export class ProviderError extends Error {
  readonly status: number;
  constructor(status: number) {
    super('El proveedor no respondió.');
    this.status = status;
  }
}

export async function modelAvailable(provider: Provider | null) {
  if (provider?.kind !== 'compatible') return false;
  try {
    const headers = provider.key ? { Authorization: `Bearer ${provider.key}` } : undefined;
    const response = await fetch(provider.url.replace(/\/chat\/completions$/, '/models'), {
      headers, redirect: 'error', signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return false;
    const { data } = await response.json() as { data?: { id: string }[] };
    return Array.isArray(data) && data.some(model => model.id === provider.model);
  } catch {
    return false;
  }
}

export async function generate(provider: Provider, instruction: string, history: Turn[], attachment?: Attachment | Attachment[], timeout = 32_000, structured: boolean | Record<string, unknown> = false, options: GenerationOptions = {}) {
  const { kind, key, url, model } = provider;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers[kind === 'gemini' ? 'x-goog-api-key' : 'Authorization'] = kind === 'gemini' ? key : `Bearer ${key}`;
  const last = history.length - 1;
  const attachments = Array.isArray(attachment) ? attachment : attachment ? [attachment] : [];
  const streaming = Boolean(options.onDelta && kind !== 'gemini' && !structured);
  const gptOss = /(?:^|\/)gpt-oss-(?:20|120)b$/.test(model);
  const body = kind === 'gemini' ? {
    systemInstruction: { parts: [{ text: instruction }] },
    contents: history.map(({ role, content }, index) => ({
      role: role === 'assistant' ? 'model' : 'user',
      parts: index === last ? [{ text: content }, ...attachments.map(inlineData => ({ inlineData }))] : [{ text: content }],
    })),
    generationConfig: { maxOutputTokens: provider.maxTokens ?? 1000,
      ...(structured && { responseMimeType: 'application/json' }) },
  } : {
    model,
    messages: [{ role: 'system', content: instruction }, ...history.map(({ role, content }, index) => ({
      role,
      content: index === last && attachments.length ? [
        { type: 'text', text: content },
        ...attachments.map(file => ({ type: 'image_url', image_url: { url: `data:${file.mimeType};base64,${file.data}` } })),
      ] : content,
    }))],
    ...(kind === 'cloudflare' || kind === 'groq' ? { max_completion_tokens: provider.maxTokens ?? 950 } : { max_tokens: provider.maxTokens ?? 950 }),
    ...(kind === 'cloudflare' && { store: false }),
    ...(gptOss && { reasoning_effort: provider.effort || 'low' }),
    ...(kind === 'groq' && { include_reasoning: false }),
    temperature: provider.temperature ?? .3, stream: streaming,
    ...(structured && { response_format: { type: 'json_object', ...(kind === 'compatible' && typeof structured === 'object' && { schema: structured }) } }),
  };
  const limit = AbortSignal.timeout(timeout);
  const signal = options.signal ? AbortSignal.any([limit, options.signal]) : limit;
  const response = await (options.send || fetch)(url, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'error', signal });
  if (!response.ok) throw new ProviderError(response.status);
  if (streaming && response.body && response.headers.get('content-type')?.includes('text/event-stream')) {
    let content = '';
    let finished = false;
    let modelId: string | undefined;
    let tokens: number | null = null;
    for await (const event of chatEvents(response.body)) {
      if (event === '[DONE]') { finished = true; break; }
      const chunk = JSON.parse(event);
      if (chunk.error) throw new ProviderError(502);
      const choice = chunk.choices?.[0];
      modelId = reportedModel(chunk.model) ?? modelId;
      tokens = usageTokens(chunk.usage?.total_tokens, chunk.usage?.prompt_tokens, chunk.usage?.completion_tokens) ?? tokens;
      options.onUsage?.({ model: modelId, tokens });
      if (choice?.finish_reason === 'stop') finished = true;
      else if (choice?.finish_reason) throw new SyntaxError('Fin de respuesta no utilizable');
      const delta = choice?.delta?.content;
      if (typeof delta !== 'string') continue;
      const text = delta.slice(0, 12_000 - content.length);
      content += text;
      if (text) options.onDelta?.(text);
      if (content.length >= 12_000) throw new SyntaxError('Respuesta supera el límite de almacenamiento');
    }
    if (!finished) throw new SyntaxError('Respuesta interrumpida');
    return content.trim();
  }
  if (kind === 'gemini') {
    const data = await response.json() as {
      candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      modelVersion?: unknown;
      usageMetadata?: { totalTokenCount?: unknown; promptTokenCount?: unknown; candidatesTokenCount?: unknown };
    };
    const usage = data.usageMetadata;
    options.onUsage?.({ model: reportedModel(data.modelVersion), tokens: usageTokens(usage?.totalTokenCount, usage?.promptTokenCount, usage?.candidatesTokenCount) });
    const candidate = data.candidates?.[0];
    if (candidate?.finishReason && candidate.finishReason !== 'STOP') throw new SyntaxError('Fin de respuesta no utilizable');
    return candidate?.content?.parts?.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('\n').trim() || '';
  }
  const data = await response.json() as {
    choices?: { finish_reason?: string; message?: { content?: unknown } }[];
    model?: unknown;
    usage?: { total_tokens?: unknown; prompt_tokens?: unknown; completion_tokens?: unknown };
  };
  const usage = data.usage;
  options.onUsage?.({ model: reportedModel(data.model), tokens: usageTokens(usage?.total_tokens, usage?.prompt_tokens, usage?.completion_tokens) });
  const choice = data.choices?.[0];
  if (choice?.finish_reason && choice.finish_reason !== 'stop') throw new SyntaxError('Fin de respuesta no utilizable');
  return typeof choice?.message?.content === 'string' ? choice.message.content.trim() : '';
}
