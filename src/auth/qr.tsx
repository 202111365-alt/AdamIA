import { useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
import { supabase } from '../supabase';

interface Challenge {
  id: string;
  proof: string;
  code: string;
  expires: number;
  image: string;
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

  useEffect(() => {
    if (!challenge || !supabase) return;
    const db = supabase;
    let active = true;
    let timer = 0;
    const challengeArgs = { challenge: challenge.id, device_proof: challenge.proof };
    const fail = (message: string) => { if (active) { setChallenge(null); setError(message); } };

    async function poll() {
      if (!active) return;
      if (Date.now() >= challenge!.expires) { fail('El QR caducó. Genera uno nuevo.'); return; }
      try {
        const status = await db.rpc('adam_qr_status', challengeArgs);
        if (!active) return;
        if (status.error) throw status.error;
        if (status.data === 'blocked' || status.data === 'invalid') { fail('El QR caducó o agotó los intentos. Genera otro.'); return; }
        if (status.data === 'approved') {
          const { data, error } = await db.functions.invoke<{ tokenHash: string }>('adam-qr', {
            body: { challenge: challenge!.id, deviceProof: challenge!.proof },
          });
          if (!active) return;
          if (error || !data?.tokenHash) throw new Error('QR no canjeable');
          const verification = await db.auth.verifyOtp({ token_hash: data.tokenHash, type: 'email' });
          if (verification.error) throw verification.error;
          return;
        }
      } catch {
        fail('No se pudo verificar el acceso por QR. Genera uno nuevo o usa tu correo.');
        return;
      }
      timer = window.setTimeout(poll, 2000);
    }
    timer = window.setTimeout(poll, 1500);
    return () => { active = false; window.clearTimeout(timer); };
  }, [challenge]);

  async function start() {
    if (!supabase || pending) return;
    setError('');
    setPending(true);
    try {
      const id = crypto.randomUUID();
      const proof = randomProof();
      const code = randomCode();
      const { data, error } = await supabase.rpc('adam_qr_start', { challenge: id, device_proof: proof, approval_code: code });
      if (error || typeof data !== 'string') throw new Error('QR no disponible');
      const url = new URL('/auth/qr', location.origin);
      url.searchParams.set('id', id);
      const QRCode = await import('qrcode');
      const image = await QRCode.toDataURL(url.href, { width: 240, margin: 2, errorCorrectionLevel: 'M' });
      setChallenge({ id, proof, code, expires: Date.parse(data), image });
    } catch {
      setError('El acceso por QR no está disponible en este momento.');
    } finally {
      setPending(false);
    }
  }

  return <div className="qr-access">
    {challenge ? <>
      <p>Escanea el QR con tu teléfono. Confirma ahí este código de seis dígitos. El QR caduca en tres minutos.</p>
      <img src={challenge.image} alt="Código QR para aprobar el acceso desde el teléfono" width={200} height={200}/>
      <strong className="qr-code">{challenge.code}</strong>
      <button className="button secondary" onClick={() => setChallenge(null)}>Cancelar acceso QR</button>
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
