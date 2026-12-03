import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { isInstitutionalEmail } from './domain';

interface AuthState {
  user: User | null;
  loading: boolean;
  blocked: boolean;
  signOut: () => Promise<boolean>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [blocked, setBlocked] = useState(false);
  const user = session?.user;
  const allowed = user?.email && user.email_confirmed_at && isInstitutionalEmail(user.email);

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user || allowed || !supabase) return;
    setBlocked(true);
    void supabase.auth.signOut({ scope: 'local' });
  }, [user, allowed]);

  const signOut = async () => {
    if (!supabase) return false;
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) return false;
    setBlocked(false);
    return true;
  };

  return <AuthContext.Provider value={{ user: allowed ? user : null, loading, blocked, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
