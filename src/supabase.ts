import { createClient } from '@supabase/supabase-js';
import { isPublicSupabaseKey } from './auth/domain';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://ifsckqkuejbgtrjscugh.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = key && isPublicSupabaseKey(key) ? createClient(url, key, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;
