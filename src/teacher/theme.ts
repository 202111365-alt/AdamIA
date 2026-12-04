import { useEffect, useState } from 'react';

type TeacherTheme = 'dark' | 'light';
const themeKey = 'adamia.teacher.theme.v1';

export function useTeacherTheme() {
  const [theme, setTheme] = useState<TeacherTheme>(() => {
    try { return localStorage.getItem(themeKey) === 'light' ? 'light' : 'dark'; }
    catch { return 'dark'; }
  });
  useEffect(() => {
    try { localStorage.setItem(themeKey, theme); } catch { /* The switch still works when storage is unavailable. */ }
  }, [theme]);
  return { theme, setTheme };
}
