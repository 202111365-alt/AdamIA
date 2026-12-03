import { supabase } from '../supabase';

export interface ChatCapabilities { available: boolean; privateInput: boolean; pdf: boolean; images: boolean }
type ProposalStatus = 'pending' | 'applied' | 'declined' | 'stale';
export type ChatProposal = { id: string; message_id: string; thread_id: string; status: ProposalStatus } & (
  | { kind: 'task.create'; payload: { title: string; courseName?: string; due: string; priority: string; courseId: string | null } }
  | { kind: 'grade.update'; payload: { title: string; courseName?: string; expectedScore: number; score: number } }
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

function encode(file: File) {
  return new Promise<{ data: string; mimeType: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.onload = () => resolve({ data: String(reader.result).split(',')[1], mimeType: file.type });
    reader.readAsDataURL(file);
  });
}

export async function requestChat(messageId: string, options: { courseId?: string; shareAcademic: boolean; shareMemory: boolean; allowProposals: boolean; file: File | null }) {
  const attachment = options.file ? await encode(options.file) : undefined;
  const result = await supabase?.functions.invoke<{ saved: boolean }>('adam-chat', { body: {
    messageId, courseId: options.courseId, shareAcademic: options.shareAcademic, shareMemory: options.shareMemory, allowProposals: options.allowProposals, attachment,
  } });
  if (result?.data?.saved) return '';
  if (result?.error?.context instanceof Response) {
    const payload = await result.error.context.json().catch(() => null);
    if (typeof payload?.error === 'string') return payload.error.slice(0, 260);
  }
  return 'Tu pregunta quedó guardada. El asistente no pudo responder en este momento.';
}
