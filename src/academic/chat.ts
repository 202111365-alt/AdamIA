import { supabase } from '../supabase';

export interface ChatCapabilities {
  available: boolean;
  privateInput: boolean;
  studyMemory?: boolean;
  coreActions?: boolean;
  localStatus?: 'credentials' | 'ready' | 'model';
  pdf: boolean;
  pdfTextOnly?: boolean;
  images: boolean;
}
type ProposalStatus = 'pending' | 'applied' | 'declined' | 'stale';
export type ChatProposal = { id: string; message_id: string; thread_id: string; status: ProposalStatus } & (
  | { kind: 'task.create'; payload: { title: string; courseName?: string; due: string; priority: string; courseId: string | null } }
  | { kind: 'grade.update'; payload: { title: string; courseName?: string; expectedScore: number; score: number } }
  | { kind: 'core.batch'; payload: { actions: { summary: string }[] } }
);

export async function chatCapabilities() {
  const result = await supabase?.functions.invoke<ChatCapabilities>('adam-chat', { method: 'GET' });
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
  return new Promise<{ data: string; mimeType: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.onload = () => resolve({ data: String(reader.result).split(',')[1], mimeType: file.type });
    reader.readAsDataURL(file);
  });
}

export async function requestChat(messageId: string, { file, ...options }: {
  courseId?: string; shareAcademic: boolean; shareMemory: boolean; shareStudyMemory: boolean; allowProposals: boolean; coreActions?: boolean; file: File | null;
}) {
  const attachment = file ? await encode(file) : undefined;
  const result = await supabase?.functions.invoke<{ saved: boolean }>('adam-chat', { body: { messageId, ...options, attachment } });
  if (result?.data?.saved) return null;
  const fallback = 'Tu pregunta quedó guardada. El asistente no pudo responder en este momento.';
  if (result?.error?.context instanceof Response) {
    const { status } = result.error.context;
    const payload = await result.error.context.json().catch(() => null);
    return { message: typeof payload?.error === 'string' ? payload.error.slice(0, 260) : fallback, status };
  }
  return { message: fallback, status: 0 };
}
