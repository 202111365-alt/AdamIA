import assert from 'node:assert/strict';
import test from 'node:test';
import { codeRequestError, passwordAccessError } from '../src/auth/errors.ts';

test('identifica el fallo real de envío aunque Supabase devuelva unexpected_failure', () => {
  const message = codeRequestError({
    status: 500, code: 'unexpected_failure', message: 'Error sending confirmation email',
  });
  assert.match(message, /configuración de envío/);
  assert.doesNotMatch(message, /Revisa tu dirección/);
  assert.doesNotMatch(codeRequestError({ status: 500, code: 'unexpected_failure' }), /configuración de envío/);
});

test('el acceso por contraseña indica el siguiente paso sin mostrar detalles internos', () => {
  assert.match(passwordAccessError({ code: 'invalid_credentials' }), /entra con un código/);
  assert.match(passwordAccessError({ code: 'email_not_confirmed' }), /Verifica el correo/);
  assert.match(passwordAccessError({ status: 429 }), /demasiados intentos/);
  assert.doesNotMatch(passwordAccessError({ message: 'private server detail' }), /private server detail/);
});

test('distingue restricciones de destinatario, cuotas y fallos de red', () => {
  assert.match(codeRequestError({ code: 'email_address_not_authorized' }), /habilitar el envío/);
  assert.match(codeRequestError({ status: 429, code: 'over_email_send_rate_limit' }), /límite de correos/);
  assert.match(codeRequestError({ status: 429, code: 'over_request_rate_limit' }), /demasiadas solicitudes/);
  assert.match(codeRequestError({ status: 0, message: 'Failed to fetch' }), /conexión/);
  assert.match(codeRequestError({ code: 'email_provider_disabled' }), /no está habilitado/);
  assert.match(codeRequestError({ code: 'unknown', message: 'private server detail' }), /No se pudo enviar/);
  assert.doesNotMatch(codeRequestError({ message: 'private server detail' }), /private server detail/);
});
