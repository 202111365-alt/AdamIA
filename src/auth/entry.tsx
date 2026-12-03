import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, GraduationCap, Mail } from 'lucide-react';
import { Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import App from '../App';
import { AppearanceProvider } from '../appearance';
import { DataProvider } from '../store';
import { googleIsEnabled, supabase } from '../supabase';
import { isInstitutionalEmail, normalizeEmail, safeReturnPath } from './domain';
import { useAuth } from './session';
import { QrApproval, QrDesktop, validQrId } from './qr';
import { clearGoogleReturnPath, getGoogleReturnPath, googleCallbackMessage, googleOAuthOptions, storeGoogleReturnPath } from './google';

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return <main className="auth-shell"><section className="card auth-card">
    <div className="auth-brand"><span className="brand-mark"><GraduationCap size={23}/></span><strong>ADAM IA</strong></div>
    <h1>{title}</h1>{children}
  </section></main>;
}

function Protected() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <AuthCard title="ADAM IA"><p role="status">Verificando sesión…</p></AuthCard>;
  if (!user) return <Navigate replace to={`/acceso?next=${encodeURIComponent(location.pathname + location.search)}`}/>;
  return <DataProvider key={user.id} user={user}><AppearanceProvider><App/></AppearanceProvider></DataProvider>;
}

function Login() {
  const [params] = useSearchParams();
  const { user, loading, blocked } = useAuth();
  const next = safeReturnPath(params.get('next'), location.origin);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [lastSent, setLastSent] = useState(0);
  if (loading) return <AuthCard title="Ingresar"><p role="status">Verificando sesión…</p></AuthCard>;
  if (user) return <Navigate replace to={next}/>;
  const configured = supabase;

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    if (!configured || pending) return;
    setError('');
    if (!isInstitutionalEmail(email)) { setError('Usa tu correo institucional @urp.edu.pe.'); return; }
    if (Date.now() - lastSent < 60_000) { setError('Espera un minuto antes de pedir otro código.'); return; }
    setPending(true);
    try {
      const { error } = await configured.auth.signInWithOtp({ email: normalizeEmail(email), options: { shouldCreateUser: true } });
      if (error) setError('No se pudo enviar el código. Revisa tu dirección institucional o inténtalo más tarde.');
      else { setSent(true); setLastSent(Date.now()); }
    } catch {
      setError('No se pudo conectar al servicio de acceso.');
    } finally {
      setPending(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!configured || pending || !/^\d{6,8}$/.test(code)) return;
    setPending(true);
    setError('');
    try {
      const { error } = await configured.auth.verifyOtp({ email: normalizeEmail(email), token: code, type: 'email' });
      if (error) setError('El código es incorrecto o caducó. Solicita otro si hace falta.');
    } catch {
      setError('No se pudo conectar al servicio de acceso.');
    } finally {
      setPending(false);
    }
  }

  async function google() {
    if (!configured || pending) return;
    setPending(true);
    setError('');
    try {
      if (!await googleIsEnabled()) {
        setError('El acceso con Google aún no está habilitado. Puedes ingresar con tu código por correo.');
        setPending(false);
        return;
      }
      storeGoogleReturnPath(next);
      const { error } = await configured.auth.signInWithOAuth({ provider: 'google', options: googleOAuthOptions(location.origin) });
      if (error) throw error;
    } catch {
      setError('No se pudo conectar con Google. Inténtalo de nuevo o ingresa por correo.');
      setPending(false);
    }
  }

  return <AuthCard title="Ingresa a tu espacio académico">
    <p>Accede con tu cuenta institucional <strong>@urp.edu.pe</strong>.</p>
    {!configured ? <p role="status" className="notice">Supabase aún no está configurado para este entorno.</p> : <>
      <button className="button secondary auth-action" disabled={pending} onClick={() => void google()}>Continuar con Google <ArrowRight size={17}/></button>
      {sent ? <form onSubmit={verify} className="functional-form">
        <p role="status">Código enviado a {normalizeEmail(email)}.</p>
        <label htmlFor="auth-code">Código de acceso</label>
        <input id="auth-code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} required value={code}
          onChange={event => setCode(event.target.value.replace(/\D/g, ''))}/>
        <button className="button" disabled={pending}>Verificar código</button>
        <div className="actions"><button type="button" className="button secondary" disabled={pending} onClick={requestCode}>Reenviar código</button>
          <button type="button" className="button secondary" disabled={pending} onClick={() => { setSent(false); setCode(''); setError(''); }}>Cambiar correo</button></div>
      </form> : <form onSubmit={requestCode} className="functional-form">
        <label htmlFor="auth-email">Correo institucional</label>
        <input id="auth-email" type="email" placeholder="usuario@urp.edu.pe" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)}/>
        <button className="button" disabled={pending}><Mail size={16}/> Enviar código</button>
      </form>}
      {(error || blocked) && <p role="alert" className="notice">{error || 'La cuenta debe tener un correo institucional verificado.'}</p>}
      {!next.startsWith('/auth/qr') && <QrDesktop/>}
    </>}
  </AuthCard>;
}

function AuthCallback() {
  const { user, loading, blocked } = useAuth();
  const { search, hash } = useLocation();
  const [next] = useState(getGoogleReturnPath);
  useEffect(() => { if (user) clearGoogleReturnPath(); }, [user]);
  if (loading) return <AuthCard title="Verificando sesión"><p role="status">Finalizando el acceso…</p></AuthCard>;
  if (user) return <Navigate replace to={next}/>;
  return <AuthCard title="Acceso sin completar">
    <p role="alert">{blocked ? 'Selecciona tu cuenta institucional verificada @urp.edu.pe.' : googleCallbackMessage(search, hash)}</p>
    <Link to={`/acceso?next=${encodeURIComponent(next)}`} className="button">Volver a ingresar</Link>
  </AuthCard>;
}

function Account() {
  const { user, loading, signOut } = useAuth();
  const [error, setError] = useState('');
  if (loading) return <AuthCard title="Cuenta"><p role="status">Verificando sesión…</p></AuthCard>;
  if (!user) return <Navigate replace to="/acceso"/>;
  return <AuthCard title="Tu cuenta">
    <p>{user.email}</p>
    <div className="actions"><Link to="/dashboard" className="button secondary">Volver</Link>
      <button className="button" onClick={async () => { if (!await signOut()) setError('No se pudo cerrar la sesión.'); }}>Cerrar sesión</button></div>
    {error && <p role="alert" className="notice">{error}</p>}
  </AuthCard>;
}

function ApproveQr() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const id = params.get('id');
  if (!validQrId(id)) return <AuthCard title="QR no válido"><Link className="button" to="/acceso">Ir al acceso</Link></AuthCard>;
  if (loading) return <AuthCard title="Aprobar acceso"><p role="status">Verificando sesión…</p></AuthCard>;
  if (!user) return <Navigate to={`/acceso?next=${encodeURIComponent('/auth/qr?id=' + id)}`} replace/>;
  return <AuthCard title="Aprobar acceso con QR"><QrApproval challenge={id} email={user.email || ''}/>
    <Link className="text-link" to="/dashboard">Volver a AdamIA</Link></AuthCard>;
}

export function AuthRoutes() {
  return <Routes>
    <Route path="/acceso" element={<Login/>}/>
    <Route path="/auth/callback" element={<AuthCallback/>}/>
    <Route path="/auth/qr" element={<ApproveQr/>}/>
    <Route path="/cuenta" element={<Account/>}/>
    <Route path="/*" element={<Protected/>}/>
  </Routes>;
}
