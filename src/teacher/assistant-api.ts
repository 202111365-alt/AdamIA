import { supabase } from '../supabase';
import type { TeacherScope } from './insights';

type Reply = { answer: string; mode: 'model'; recordIds?: string[] };
const localEndpoint = 'http://127.0.0.1:54324/functions/v1/adam-teacher-chat';

async function invoke<T>(method: 'GET' | 'POST', body?: unknown, signal?: AbortSignal): Promise<T> {
  if (!supabase) throw new Error('Supabase no está configurado.');
  const timeout = AbortSignal.timeout(45000);
  const limited = signal ? AbortSignal.any([signal, timeout]) : timeout;
  if (import.meta.env.DEV && import.meta.env.VITE_ADAM_TEACHER_AI_LOCAL === 'true') {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Inicia sesión como docente para usar la IA.');
    const response = await fetch(localEndpoint, { method, signal: limited, redirect: 'error', cache: 'no-store',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'La IA docente no pudo responder.');
    return data as T;
  }
  const result = await supabase.functions.invoke<T>('adam-teacher-chat', { method, body: body as Record<string, unknown> | undefined, signal: limited });
  if (result.error) {
    const response = result.error.context instanceof Response ? result.error.context : null;
    const details = await response?.json().catch(() => null);
    const fallback = response?.status === 429
      ? 'Alcanzaste el límite del asistente docente. Puedes continuar con el análisis de datos.'
      : 'El servicio docente no devolvió una respuesta. Intenta enviar la consulta de nuevo.';
    throw new Error(typeof details?.error === 'string' ? details.error.slice(0, 300) : fallback);
  }
  if (!result.data) throw new Error('La IA no entregó una respuesta.');
  return result.data;
}
export function teacherAICapabilities(signal: AbortSignal) {
  return invoke<{ available: boolean; privateInput: boolean; presentation?: boolean; provider?: string }>('GET', undefined, signal);
}
export async function askTeacherAI(question: string, scope: TeacherScope, history: { role: 'user' | 'assistant'; content: string }[], signal: AbortSignal) {
  const reply = await invoke<Reply>('POST', { question, scope, history: history.slice(-6).map(turn => ({ ...turn, content: turn.content.slice(0, 1200) })), shareData: true }, signal);
  if (typeof reply.answer !== 'string' || !reply.answer.trim()) throw new Error('La IA no entregó una respuesta utilizable.');
  return reply;
}
