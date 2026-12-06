import { supabase } from '../supabase';
import { readPages, readResult } from '../supabase-data';
import type { Message, Thread } from '../types';

type ThreadRow = { id: string; title: string; created_at: string; adam_messages?: { created_at: string }[] };
type MessageRow = { id: string; thread_id: string; role: Message['role']; content: string; created_at: string; agent_execution?: Message['agentExecution'] | null };
export type SavedMessage = { threadId: string; messageId: string };

function db() {
  if (!supabase) throw new Error('El servicio de conversaciones no está configurado.');
  return supabase;
}

export async function listThreads(): Promise<Thread[]> {
  const rows = await readPages<ThreadRow>((from, to) => db().from('adam_threads').select('id,title,created_at,adam_messages(created_at)')
    .order('created_at', { referencedTable: 'adam_messages', ascending: false })
    .limit(1, { referencedTable: 'adam_messages' })
    .order('created_at', { ascending: false }).order('id').range(from, to));
  return rows.map(({ id, title, created_at, adam_messages }) => ({
    id, title, createdAt: created_at, lastActivityAt: adam_messages?.[0]?.created_at,
  }));
}

export async function listMessages(threadId: string): Promise<Message[]> {
  const columns = 'id,thread_id,role,content,created_at';
  const load = (select: string) => readPages<MessageRow>((from, to) => db().from('adam_messages').select(select)
    .eq('thread_id', threadId).order('created_at').order('id').range(from, to));
  const rows = await load(`${columns},agent_execution`).catch((error: { code?: string; message?: string }) => {
    if (error.code !== '42703' || !error.message?.includes('agent_execution')) throw error;
    return load(columns);
  });
  return rows.map(({ id, thread_id, role, content, created_at, agent_execution }) => ({
    id, threadId: thread_id, role, content, createdAt: created_at,
    ...(role === 'assistant' && agent_execution && { agentExecution: agent_execution }),
  }));
}

export function addMessage(threadId: string | null, content: string) {
  return readResult<SavedMessage>(db().rpc('adam_add_message', { requested_thread: threadId, message_text: content }));
}

export async function deleteThread(id: string) {
  const deleted = await readResult<{ id: string } | null>(
    db().from('adam_threads').delete().eq('id', id).select('id').maybeSingle(),
  );
  if (!deleted) throw new Error('La conversación ya no está disponible.');
}
