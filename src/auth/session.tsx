import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { isInstitutionalEmail } from './domain';

export type PortalRole = 'student' | 'teacher';

interface AuthState {
  user: User | null;
  role: PortalRole | null;
  roleError: boolean;
  retryRole: () => void;
  loading: boolean;
  blocked: boolean;
  signOut: () => Promise<boolean>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loadingSession, setLoadingSession] = useState(Boolean(supabase));
  const [blocked, setBlocked] = useState(false);
  const [membership, setMembership] = useState<{ userId: string; role: PortalRole | null } | null>(null);
  const [roleAttempt, setRoleAttempt] = useState(0);
  const account = session?.user;
  const user = account?.email && account.email_confirmed_at && isInstitutionalEmail(account.email) ? account : null;
  const userId = user?.id;
  const resolved = userId && membership?.userId === userId ? membership : null;

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) setMembership(null);
      setLoadingSession(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!account || user || !supabase) return;
    setBlocked(true);
    void supabase.auth.signOut({ scope: 'local' });
  }, [account, user]);

  useEffect(() => {
    const client = supabase;
    if (!userId || !client) return;
    const controller = new AbortController();
    const resolve = async () => {
      try {
        const { data, error } = await client.from('adam_teachers').select('user_id')
          .eq('user_id', userId).abortSignal(controller.signal).maybeSingle();
        if (error) throw error;
        if (!controller.signal.aborted) setMembership({ userId, role: data ? 'teacher' : 'student' });
      } catch {
        if (!controller.signal.aborted) setMembership({ userId, role: null });
      }
    };
    void resolve();
    return () => controller.abort();
  }, [userId, roleAttempt]);

  const signOut = async () => {
    if (!supabase) return false;
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) return false;
    setMembership(null);
    setBlocked(false);
    return true;
  };

  return <AuthContext.Provider value={{
    user, role: resolved?.role ?? null, roleError: Boolean(resolved && !resolved.role),
    loading: loadingSession || Boolean(userId && !resolved), blocked, signOut,
    retryRole: () => { setMembership(null); setRoleAttempt(attempt => attempt + 1); },
  }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
