import { createClient } from '@supabase/supabase-js';
import { isPublicSupabaseKey } from './auth/domain';
import { hostedDevChatFetch, localChatFetch } from './academic/chat-transport';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://ifsckqkuejbgtrjscugh.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const localAssistant = import.meta.env.DEV && import.meta.env.VITE_ADAM_AI_LOCAL === 'true';
const devAssistantFetch = import.meta.env.DEV
  ? localAssistant ? localChatFetch(url, hostedDevChatFetch(url)) : hostedDevChatFetch(url)
  : undefined;

export const supabase = key && isPublicSupabaseKey(key) ? createClient(url, key, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  ...(devAssistantFetch && { global: { fetch: devAssistantFetch } }),
}) : null;

export function createRecoveryClient() {
  return key && isPublicSupabaseKey(key) ? createClient(url, key, {
    auth: {
      flowType: 'pkce', persistSession: false, autoRefreshToken: false,
      detectSessionInUrl: false, storageKey: 'adamia-password-recovery',
    },
  }) : null;
}
