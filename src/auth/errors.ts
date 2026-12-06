type AccessError = { code?: string; status?: number; message?: string };

export function passwordAccessError(error: AccessError) {
  if (error.code === 'email_not_confirmed') return 'Verifica el correo institucional. Puedes ingresar con un código por correo.';
  if (error.status === 429) return 'Hubo demasiados intentos. Espera unos minutos antes de volver a intentar.';
  if (error.status === 0 || (error.status && error.status >= 500)) return 'No se pudo conectar al servicio de acceso. Inténtalo de nuevo.';
  return 'El correo o la contraseña son incorrectos. Si tienes acceso al correo, entra con un código para configurar tu contraseña.';
}

export function codeRequestError(error: AccessError) {
  if (error.code === 'over_email_send_rate_limit') {
    return 'El servicio alcanzó su límite de correos. Inténtalo más tarde o contacta al administrador.';
  }
  if (error.code === 'over_request_rate_limit' || error.status === 429) {
    return 'Se hicieron demasiadas solicitudes. Espera unos minutos antes de pedir otro código.';
  }
  if (error.code === 'email_address_not_authorized') {
    return 'El servicio de correo aún no permite enviar a esta dirección. Contacta al administrador para habilitar el envío.';
  }
  if (/error sending (confirmation|magic link) email/i.test(error.message || '')) {
    return 'El servicio de acceso no pudo enviar el correo. Contacta al administrador para revisar la configuración de envío.';
  }
  if (error.code === 'email_provider_disabled' || error.code === 'signup_disabled' || error.code === 'otp_disabled') {
    return 'El acceso por código no está habilitado para esta cuenta. Contacta al administrador.';
  }
  if (error.status === 0 || /failed to fetch|fetch failed|networkerror/i.test(error.message || '')) {
    return 'No se pudo conectar al servicio de acceso. Revisa tu conexión e inténtalo de nuevo.';
  }
  if (error.status && error.status >= 500) {
    return 'El servicio de acceso tuvo un problema. Inténtalo más tarde o contacta al administrador.';
  }
  return 'No se pudo enviar el código. Inténtalo más tarde o contacta al administrador si el problema continúa.';
}
