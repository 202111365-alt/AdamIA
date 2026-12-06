import { normalizeEmail } from '../auth/domain.ts';

export const demoTeacherEmail = 'docente@urp.edu.pe';
export const demoTeacherRoot = '/docente/demo';

// This session opens only the browser's sample data. It never represents a Supabase user.
const sessionKey = 'adamia.teacher.sample.session';
const demoPassword = '12345678';

export function isDemoTeacherEmail(email: string) {
  return normalizeEmail(email) === demoTeacherEmail;
}

export function signInDemoTeacher(email: string, password: string, storage = sessionStorage) {
  if (!isDemoTeacherEmail(email) || password !== demoPassword) return false;
  storage.setItem(sessionKey, demoTeacherEmail);
  return true;
}

export function isDemoTeacherSignedIn(storage?: Storage) {
  try { return (storage ?? sessionStorage).getItem(sessionKey) === demoTeacherEmail; }
  catch { return false; }
}

export function signOutDemoTeacher(storage = sessionStorage) {
  storage.removeItem(sessionKey);
}
