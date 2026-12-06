import { useState } from 'react';

export type TeacherTheme = 'dark' | 'light';
const themeKey = 'adamia.teacher.theme.v1';

type TeacherAppearance = { theme: TeacherTheme; accent: string | null };

export function useTeacherTheme(account: string) {
  const storageKey = `adamia.teacher.appearance.${account}`;
  const [session, setSession] = useState<{ account: string; value: TeacherAppearance } | null>(null);
  function read(): TeacherAppearance {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      return {
        theme: (stored?.theme ?? localStorage.getItem(themeKey)) === 'dark' ? 'dark' : 'light',
        accent: typeof stored?.accent === 'string' && /^#[0-9a-f]{6}$/i.test(stored.accent) ? stored.accent : null,
      };
    } catch { return { theme: 'light', accent: null }; }
  }
  const value = session?.account === account ? session.value : read();
  function save(changes: Partial<TeacherAppearance>) {
    const next = { ...value, ...changes };
    setSession({ account, value: next });
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Preserve changes for this session. */ }
  }
  return { ...value, setTheme: (theme: TeacherTheme) => save({ theme }), setAccent: (accent: string | null) => save({ accent }) };
}
