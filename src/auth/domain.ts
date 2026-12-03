export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function isInstitutionalEmail(value: string) {
  return /^[^@\s]+@urp\.edu\.pe$/u.test(normalizeEmail(value));
}

export function safeReturnPath(value: string | null, origin: string) {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/dashboard';
  const url = new URL(value, origin);
  return url.origin === origin && url.pathname !== '/acceso' && !url.pathname.startsWith('/auth/callback') ? url.pathname + url.search : '/dashboard';
}

export function isPublicSupabaseKey(value: string) {
  if (/^sb_publishable_[\w-]+$/.test(value)) return true;
  try {
    const payload = value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).role === 'anon';
  } catch {
    return false;
  }
}
