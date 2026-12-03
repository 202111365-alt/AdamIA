import { safeReturnPath } from './domain';

const returnKey = 'adam-ia:auth-return';

export function googleOAuthOptions(origin: string) {
  return {
    redirectTo: new URL('/auth/callback', origin).href,
    queryParams: { hd: 'urp.edu.pe', prompt: 'select_account' },
  };
}

export function storeGoogleReturnPath(next: string) {
  sessionStorage.setItem(returnKey, safeReturnPath(next, location.origin));
}

export function getGoogleReturnPath() {
  try {
    return safeReturnPath(sessionStorage.getItem(returnKey), location.origin);
  } catch {
    return '/dashboard';
  }
}

export function clearGoogleReturnPath() {
  try { sessionStorage.removeItem(returnKey); } catch { /* Storage may be unavailable. */ }
}

export function googleCallbackMessage(search: string, hash: string) {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  const result = query.get('error_code') || fragment.get('error_code') || query.get('error') || fragment.get('error');
  switch (result) {
    case 'access_denied':
      return 'Google rechazó o canceló el acceso. Selecciona tu cuenta institucional @urp.edu.pe o ingresa por correo.';
    case 'bad_oauth_state':
    case 'flow_state_not_found':
    case 'flow_state_expired':
      return 'La solicitud de Google venció. Vuelve a iniciar el acceso desde este navegador.';
    case 'identity_already_exists':
      return 'La identidad de Google ya está asociada a otra cuenta. Ingresa con el mismo correo institucional que usaste antes.';
    default:
      return 'No pudimos completar el acceso con Google. Inténtalo de nuevo o ingresa por correo.';
  }
}
