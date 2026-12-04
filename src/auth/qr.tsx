import { useEffect, useRef, useState } from 'react';
import { QrCode } from 'lucide-react';
import { supabase } from '../supabase';
import { qrApprovalOrigin } from './qr-origin';

interface Challenge {
  id: string;
  proof: string;
  code: string;
  expires: number;
  image: string;
  approvalUrl: string;
}

function randomProof() {
  return [...crypto.getRandomValues(new Uint8Array(32))].map(value => value.toString(16).padStart(2, '0')).join('');
}

function randomCode() {
  const value = new Uint32Array(1);
  do { crypto.getRandomValues(value); } while (value[0] >= 4_294_000_000);
  return String(value[0] % 1_000_000).padStart(6, '0');
}

export function validQrId(value: string | null): value is string {
  return value !== null && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
}

export function QrDesktop() {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const confirmationLink = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!challenge || !supabase) return;
    confirmationLink.current?.focus({ preventScroll: true });
    const db = supabase;
    const { id, proof, expires } = challenge;
    let active = true;
    let timer = 0;
    let statusFailures = 0;
    const fail = (message: string) => {
      if (active) {
        setFinishing(false);
        setChallenge(null);
        setError(message);
      }
    };
    const countdown = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) fail('El QR caducó. Genera uno nuevo.');
    }, 1000);

    async function poll() {
      if (!active) return;
      if (Date.now() >= expires) { fail('El QR caducó. Genera uno nuevo.'); return; }
      let state: unknown;
      try {
        const status = await db.rpc('adam_qr_status', { challenge: id, device_proof: proof });
        if (status.error) throw status.error;
        state = status.data;
        statusFailures = 0;
      } catch {
        if (!active) return;
        if (++statusFailures >= 3) fail('Se perdió la conexión con el acceso QR. Genera otro o usa tu correo.');
        else timer = window.setTimeout(poll, 2000);
        return;
      }
      if (!active) return;
      if (state === 'blocked' || state === 'invalid') {
        fail('El QR ya se utilizó, caducó o agotó los intentos. Genera otro.');
        return;
      }
      if (state === 'approved') {
        window.clearInterval(countdown);
        setFinishing(true);
        try {
          const { data, error } = await db.functions.invoke<{ tokenHash: string }>('adam-qr', { body: { challenge: id, deviceProof: proof } });
          if (!active) return;
          if (error || !data?.tokenHash) throw new Error('QR no canjeable');
          const verification = await db.auth.verifyOtp({ token_hash: data.tokenHash, type: 'email' });
          if (verification.error) throw verification.error;
        } catch {
          fail('No se pudo finalizar la sesión QR. Genera uno nuevo o ingresa por correo.');
        }
        return;
      }
      timer = window.setTimeout(poll, 2000);
    }
    timer = window.setTimeout(poll, 1500);
    return () => { active = false; window.clearTimeout(timer); window.clearInterval(countdown); };
  }, [challenge]);

  async function start() {
    if (!supabase || pending) return;
    setError('');
    const origin = qrApprovalOrigin(location.origin, import.meta.env.VITE_ADAM_PUBLIC_ORIGIN);
    if (!origin) {
      setError('Para escanear desde tu celular, abre AdamIA en una dirección HTTPS accesible desde ambos dispositivos.');
      return;
    }
    setPending(true);
    setFinishing(false);
    try {
      const status = await supabase.functions.invoke<{ available: boolean }>('adam-qr', { method: 'GET' });
      if (status.error || !status.data?.available) {
        setError('El acceso por QR aún no está habilitado para este sitio. Puedes ingresar con tu código por correo.');
        return;
      }
      const proof = randomProof();
      const code = randomCode();
      const { data, error } = await supabase.rpc('adam_qr_start', { device_proof: proof, approval_code: code });
      if (error?.code === 'PGRST202') {
        setError('El acceso por QR requiere una actualización en Supabase. Puedes ingresar por correo.');
        return;
      }
      const id: string | null = typeof data?.challenge === 'string' ? data.challenge : null;
      const expires = typeof data?.expiresAt === 'string' ? Date.parse(data.expiresAt) : NaN;
      if (error || !validQrId(id) || !Number.isFinite(expires) || expires <= Date.now()) throw new Error('QR no disponible');
      const url = new URL('/auth/qr', origin);
      url.searchParams.set('id', id);
      const QRCode = await import('qrcode');
      const image = await QRCode.toDataURL(url.href, { width: 240, margin: 2, errorCorrectionLevel: 'M' });
      setRemaining(Math.ceil((expires - Date.now()) / 1000));
      setChallenge({ id, proof, code, expires, image, approvalUrl: url.href });
    } catch {
      setError('El acceso por QR no está disponible en este momento.');
    } finally {
      setPending(false);
    }
  }

  return <div className="qr-access">
    {challenge ? <>
      <p>Escanea el QR con tu teléfono, abre AdamIA y confirma allí el código de seis dígitos.</p>
      <img src={challenge.image} alt="Código QR para aprobar el acceso desde el teléfono" width={200} height={200}/>
      <strong className="qr-code">{challenge.code}</strong>
      <small>Caduca en {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</small>
      <a className="text-link" ref={confirmationLink} href={challenge.approvalUrl} target="_blank" rel="noreferrer">Abrir confirmación en otra pestaña</a>
      {finishing ? <p role="status">Confirmado. Abriendo tu sesión…</p> :
        <button className="button secondary" onClick={() => setChallenge(null)}>Cancelar acceso QR</button>}
    </> : <button className="button secondary auth-action" disabled={pending} onClick={() => void start()}>Ingresar con QR <QrCode size={18}/></button>}
    {error && <p role="alert" className="notice">{error}</p>}
  </div>;
}

export function QrApproval({ challenge, email }: { challenge: string; email: string }) {
  const [code, setCode] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  if (done) return <p role="status">Acceso aprobado. Vuelve al navegador donde generaste el QR.</p>;
  return <>
    <p>Vas a autorizar el acceso de <strong>{email}</strong> en otro navegador. Escribe el código de seis dígitos que aparece allí. Aprueba únicamente si tú abriste AdamIA en ese dispositivo.</p>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (!supabase || pending || !/^\d{6}$/.test(code)) return;
      setPending(true);
      setError('');
      try {
        const { data, error } = await supabase.rpc('adam_qr_approve', { challenge, approval_code: code });
        if (data && !error) setDone(true);
        else setError('El código es incorrecto, caducó o la solicitud ya se usó.');
      } catch {
        setError('No se pudo aprobar el acceso.');
      } finally {
        setPending(false);
      }
    }}>
      <label htmlFor="qr-code">Código que ves en el otro navegador</label>
      <input id="qr-code" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required value={code}
        onChange={event => setCode(event.target.value.replace(/\D/g, ''))}/>
      <button className="button" disabled={pending}>Aprobar este acceso</button>
    </form>
    {error && <p role="alert" className="notice">{error}</p>}
  </>;
}
