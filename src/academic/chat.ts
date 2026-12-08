import { supabase } from '../supabase';
import { chatEvents } from './chat-events';

export interface ChatCapabilities {
  available: boolean;
  privateInput: boolean;
  studyMemory?: boolean;
  coreActions?: boolean;
  academicAgents?: boolean;
  academicQueries?: boolean;
  academicContext?: boolean;
  presentation?: boolean;
  localStatus?: 'credentials' | 'ready' | 'model';
  pdf: boolean;
  pdfTextOnly?: boolean;
  images: boolean;
  documents?: boolean;
}
type ProposalStatus = 'pending' | 'applied' | 'declined' | 'stale';
export type ChatProposal = { id: string; message_id: string; thread_id: string; status: ProposalStatus } & (
  | { kind: 'task.create'; payload: { title: string; courseName?: string; due: string; priority: string; courseId: string | null } }
  | { kind: 'grade.update'; payload: { title: string; courseName?: string; expectedScore: number; score: number } }
  | { kind: 'core.batch'; payload: { actions: { summary: string }[] } }
);

export async function chatCapabilities() {
  const result = await supabase?.functions.invoke<ChatCapabilities>('adam-chat', {
    method: 'GET', signal: AbortSignal.timeout(6000),
  });
  return result && !result.error ? result.data : null;
}

export async function listChatProposals(threadId: string) {
  const result = await supabase?.from('adam_chat_proposals').select('id,message_id,thread_id,kind,payload,status').eq('thread_id', threadId);
  if (result?.error) throw result.error;
  return (result?.data || []) as ChatProposal[];
}

export async function decideChatProposal(id: string, approve: boolean) {
  const result = await supabase?.rpc('adam_confirm_chat_change', { proposal_id: id, approve });
  if (result?.error || !['applied', 'declined', 'stale'].includes(result?.data)) throw new Error('Propuesta no disponible.');
  return result?.data as ProposalStatus;
}

export async function loadStudyMemory(userId: string) {
  const result = await supabase?.from('adam_study_memory').select('study_context').eq('user_id', userId).maybeSingle();
  if (!result || result.error) throw new Error('Memoria de estudio no disponible.');
  return (result.data?.study_context as string | undefined) ?? '';
}

export async function saveStudyMemory(userId: string, note: string) {
  const table = supabase?.from('adam_study_memory');
  const result = await (note
    ? table?.upsert({ user_id: userId, study_context: note })
    : table?.delete().eq('user_id', userId));
  if (!result || result.error) throw new Error('No se pudo guardar la memoria de estudio.');
}

function encode(file: File) {
  return new Promise<{ data: string; name: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.onload = () => resolve({ data: String(reader.result).split(',')[1], name: file.name });
    reader.readAsDataURL(file);
  });
}

export async function requestChat(messageId: string, courseId: string | undefined, files: File[], onDelta?: (text: string) => void, academicOnly = false) {
  const attachments = files.length ? await Promise.all(files.map(encode)) : undefined;
  const result = await supabase?.functions.invoke<{ saved: boolean } | Response>('adam-chat', {
    body: { messageId, courseId, attachments, stream: Boolean(onDelta), academicOnly },
  });
  const fallback = 'Tu pregunta quedó guardada. El asistente no pudo responder en este momento.';
  if (result?.data instanceof Response) {
    if (result.data.body) for await (const event of chatEvents(result.data.body)) {
      const part = JSON.parse(event);
      if (typeof part.delta === 'string') onDelta?.(part.delta);
      if (part.saved === true) return null;
      if (typeof part.error === 'string') return { message: part.error.slice(0, 260), status: Number(part.status) || 0 };
    }
    return { message: 'La respuesta se interrumpió. Tu pregunta sigue en el historial.', status: 0 };
  }
  if (result?.data?.saved) return null;
  if (result?.error?.context instanceof Response) {
    const { status } = result.error.context;
    const payload = await result.error.context.json().catch(() => null);
    const message = status === 429 ? 'Alcanzaste el límite de consultas. Tu pregunta quedó guardada. Vuelve a intentarlo más tarde.' : fallback;
    return { message: typeof payload?.error === 'string' ? payload.error.slice(0, 260) : message, status };
  }
  return { message: fallback, status: 0 };
}
