import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://ifsckqkuejbgtrjscugh.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// This client must receive only a publishable (or legacy anon) key.
function isPublicKey(value: string) {
  if (value.startsWith('sb_publishable_')) return true;
  try {
    const payload = value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).role === 'anon';
  } catch {
    return false;
  }
}

export const supabase = key && isPublicKey(key) ? createClient(url, key, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;
