import { useId, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { codeRequestError } from './errors';

export function PasswordForm({ client, onSaved, onPending }: {
  client: SupabaseClient;
  onSaved: () => void | Promise<void>;
  onPending?: (pending: boolean) => void;
}) {
  const helpId = useId();
  const [pending, setPending] = useState(false);
  const [challenge, setChallenge] = useState(false);
  const [needsCurrent, setNeedsCurrent] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function execute(action: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    onPending?.(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch { setError('No se pudo conectar al servicio de acceso.'); }
    finally { setPending(false); onPending?.(false); }
  }

  async function sendChallenge() {
    const { error } = await client.auth.reauthenticate();
    if (error) setError(codeRequestError(error));
    else { setChallenge(true); setNotice('Enviamos un código de seguridad a tu correo institucional.'); }
  }

  function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get('password') ?? '');
    if (password !== fields.get('confirmation')) {
      setNotice('');
      setError('Las contraseñas no coinciden.');
      return;
    }
    void execute(async () => {
      const nonce = fields.get('nonce');
      const currentPassword = fields.get('currentPassword');
      const { error } = await client.auth.updateUser({
        password,
        ...(nonce && { nonce: String(nonce) }),
        ...(currentPassword && { current_password: String(currentPassword) }),
      });
      if (!error) {
        form.reset();
        setChallenge(false);
        setNeedsCurrent(false);
        await onSaved();
        return;
      }
      switch (error.code) {
        case 'reauthentication_needed': await sendChallenge(); break;
        case 'reauthentication_not_valid': setError('El código de seguridad es incorrecto o caducó. Solicita otro.'); break;
        case 'current_password_required':
        case 'current_password_invalid':
          setNeedsCurrent(true);
          setError('Introduce la contraseña actual. Si la olvidaste, usa la opción de recuperación.');
          break;
        case 'same_password': setError('Elige una contraseña diferente de la actual.'); break;
        case 'weak_password': setError('Elige una contraseña más segura que cumpla los requisitos del proyecto.'); break;
        default: setError(error.status === 401 || error.status === 403
          ? 'La sesión ya no está disponible. Vuelve a verificar tu correo.'
          : 'No se pudo guardar la contraseña. Inténtalo de nuevo.');
      }
    });
  }

  return <form className="functional-form" onSubmit={savePassword}>
    <p id={helpId} className="muted">Usa al menos 8 caracteres.</p>
    {needsCurrent && <label>Contraseña actual<input name="currentPassword" type="password" autoComplete="current-password" required/></label>}
    <label>Nueva contraseña<input name="password" type="password" autoComplete="new-password" aria-describedby={helpId} required minLength={8}/></label>
    <label>Repite la contraseña<input name="confirmation" type="password" autoComplete="new-password" required minLength={8}/></label>
    {challenge && <>
      <label>Código de seguridad<input name="nonce" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} required/></label>
      <button className="text-link password-resend" type="button" disabled={pending} onClick={() => void execute(sendChallenge)}>Reenviar código de seguridad</button>
    </>}
    <button className="button" disabled={pending}>{pending ? 'Guardando…' : 'Guardar contraseña'}</button>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="notice">{error}</p>}
  </form>;
}
