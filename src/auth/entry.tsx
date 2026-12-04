import { lazy, Suspense, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, GraduationCap, Mail } from 'lucide-react';
import { Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import App from '../App';
import { AppearanceProvider } from '../appearance';
import { DataProvider } from '../store';
import { supabase } from '../supabase';
import { isInstitutionalEmail, normalizeEmail, safeReturnPath } from './domain';
import { codeRequestError } from './errors';
import { useAuth } from './session';

const TeacherPortal = lazy(() => import('../teacher/portal'));
const TeacherDemoLogin = lazy(() => import('../teacher/portal').then(module => ({ default: module.TeacherDemoLogin })));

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

function Login({ teacher = false }: { teacher?: boolean }) {
  const [params] = useSearchParams();
  const { user, loading, blocked } = useAuth();
  const next = teacher ? '/docente' : safeReturnPath(params.get('next'), location.origin);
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
      if (error) setError(codeRequestError(error));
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

  return <AuthCard title={teacher ? 'Ingresa a tu espacio docente' : 'Ingresa a tu espacio académico'}>
    <p>{teacher ? 'Acompaña a tus estudiantes con tu cuenta institucional ' : 'Accede con tu cuenta institucional '}<strong>@urp.edu.pe</strong>.</p>
    {!configured ? <p role="status" className="notice">Supabase aún no está configurado para este entorno.</p> : <>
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
    </>}
    <div className="auth-teacher-link">
      {teacher ? <><Link to="/docente/demo/acceso" className="button secondary">Probar portal docente</Link><p className="muted">Demostración con correo y contraseña de prueba, sin datos reales.</p><Link className="text-link" to="/acceso">Soy estudiante · Volver al acceso</Link></>
        : <><Link className="button secondary" to="/docente/acceso">Soy profesor · Iniciar sesión aquí</Link><p className="muted">Accede a las alertas y al seguimiento de tus estudiantes.</p></>}
    </div>
  </AuthCard>;
}

function AuthCallback() {
  const { user, loading, blocked } = useAuth();
  if (loading) return <AuthCard title="Verificando sesión"><p role="status">Finalizando el acceso…</p></AuthCard>;
  if (user) return <Navigate replace to="/dashboard"/>;
  return <AuthCard title="Acceso sin completar">
    <p role="alert">{blocked ? 'Selecciona tu cuenta institucional verificada @urp.edu.pe.' : 'Solicita un código en AdamIA para volver a ingresar.'}</p>
    <Link to="/acceso" className="button"><ArrowRight size={17}/> Volver a ingresar</Link>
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

export function AuthRoutes() {
  return <Routes>
    <Route path="/acceso" element={<Login/>}/>
    <Route path="/docente/acceso" element={<Login teacher/>}/>
    <Route path="/docente/demo/acceso" element={<Suspense fallback={<p role="status">Cargando demostración…</p>}><TeacherDemoLogin/></Suspense>}/>
    <Route path="/docente/demo/*" element={<Suspense fallback={<p role="status">Cargando portal docente…</p>}><TeacherPortal demo/></Suspense>}/>
    <Route path="/docente/*" element={<Suspense fallback={<p role="status">Cargando portal docente…</p>}><TeacherPortal/></Suspense>}/>
    <Route path="/auth/callback" element={<AuthCallback/>}/>
    <Route path="/auth/qr" element={<Navigate replace to="/acceso"/>}/>
    <Route path="/cuenta" element={<Account/>}/>
    <Route path="/*" element={<Protected/>}/>
  </Routes>;
}
