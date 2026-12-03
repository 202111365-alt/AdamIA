import { createClient } from '@supabase/supabase-js';
import { isPublicSupabaseKey } from './auth/domain';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://ifsckqkuejbgtrjscugh.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = key && isPublicSupabaseKey(key) ? createClient(url, key, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

export async function googleIsEnabled() {
  if (!key || !supabase) return false;
  const response = await fetch(new URL('/auth/v1/settings', url), {
    headers: { apikey: key }, signal: AbortSignal.timeout(6000), cache: 'no-store',
  });
  if (!response.ok) throw new Error('No se pudo consultar Supabase Auth.');
  const settings = await response.json() as { external?: { google?: boolean } };
  return settings.external?.google === true;
}
