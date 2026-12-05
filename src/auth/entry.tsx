import { lazy, Suspense, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, GraduationCap, Mail } from 'lucide-react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import App from '../App';
import { AppearanceProvider } from '../appearance';
import { DataProvider } from '../store';
import { supabase } from '../supabase';
import { isInstitutionalEmail, normalizeEmail, safeReturnPath } from './domain';
import { codeRequestError, passwordAccessError } from './errors';
import { useAuth } from './session';
import { demoTeacherEmail, demoTeacherRoot, isDemoTeacherEmail, isDemoTeacherSignedIn, signInDemoTeacher } from '../teacher/demo-access';

const TeacherPortal = lazy(() => import('../teacher/portal'));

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
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user, loading, blocked } = useAuth();
  const next = teacher ? '/docente' : safeReturnPath(params.get('next'), location.origin);
  const [email, setEmail] = useState(teacher ? demoTeacherEmail : '');
  const [password, setPassword] = useState('');
  const [method, setMethod] = useState<'password' | 'code'>('password');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [lastSent, setLastSent] = useState(0);
  if (teacher && isDemoTeacherSignedIn()) return <Navigate replace to={demoTeacherRoot}/>;
  if (!teacher && loading) return <AuthCard title="Ingresar"><p role="status">Verificando sesión…</p></AuthCard>;
  if (!teacher && user) return <Navigate replace to={next}/>;
  const configured = supabase;
  const domainError = normalizeEmail(email).endsWith('@uro.edu.pe')
    ? 'Revisa el correo: el dominio institucional es @urp.edu.pe.'
    : 'Usa tu correo institucional @urp.edu.pe.';

  async function loginWithPassword(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError('');
    if (teacher && isDemoTeacherEmail(email)) {
      try {
        if (signInDemoTeacher(email, password)) navigate(demoTeacherRoot, { replace: true });
        else setError('La contraseña de la cuenta de prueba es incorrecta.');
      } catch {
        setError('El navegador debe permitir el almacenamiento de sesión para usar la cuenta de prueba.');
      }
      return;
    }
    if (!isInstitutionalEmail(email)) { setError(domainError); return; }
    if (!configured) { setError('El servicio de acceso institucional no está configurado.'); return; }
    setPending(true);
    try {
      const { error } = await configured.auth.signInWithPassword({ email: normalizeEmail(email), password });
      if (error) setError(passwordAccessError(error));
      else if (teacher) navigate(next, { replace: true });
    } catch {
      setError('No se pudo conectar al servicio de acceso.');
    } finally {
      setPending(false);
    }
  }

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    if (!configured || pending) return;
    setError('');
    if (teacher && isDemoTeacherEmail(email)) { setError('La cuenta de prueba se abre con contraseña.'); return; }
    if (!isInstitutionalEmail(email)) { setError(domainError); return; }
    if (Date.now() - lastSent < 60_000) { setError('Espera un minuto antes de pedir otro código.'); return; }
    setPending(true);
    try {
      const { error } = await configured.auth.signInWithOtp({ email: normalizeEmail(email), options: { shouldCreateUser: !teacher } });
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
      else if (teacher) navigate(next, { replace: true });
    } catch {
      setError('No se pudo conectar al servicio de acceso.');
    } finally {
      setPending(false);
    }
  }

  return <AuthCard title={teacher ? 'Ingresa a tu espacio docente' : 'Ingresa a tu espacio académico'}>
    <p>{teacher ? 'Acompaña a tus estudiantes con tu cuenta institucional ' : 'Accede con tu cuenta institucional '}<strong>@urp.edu.pe</strong>.</p>
    {!configured && !teacher ? <p role="status" className="notice">Supabase aún no está configurado para este entorno.</p> : <>
      {method === 'code' && sent ? <form onSubmit={verify} className="functional-form">
        <p role="status">Código enviado a {normalizeEmail(email)}.</p>
        <label htmlFor="auth-code">Código de acceso</label>
        <input id="auth-code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} required value={code}
          onChange={event => setCode(event.target.value.replace(/\D/g, ''))}/>
        <button className="button" disabled={pending}>Verificar código</button>
        <div className="actions"><button type="button" className="button secondary" disabled={pending} onClick={requestCode}>Reenviar código</button>
          <button type="button" className="button secondary" disabled={pending} onClick={() => { setSent(false); setCode(''); setError(''); }}>Cambiar correo</button></div>
      </form> : <form onSubmit={method === 'password' ? loginWithPassword : requestCode} className="functional-form">
        <label htmlFor="auth-email">Correo institucional</label>
        <input id="auth-email" type="email" placeholder="usuario@urp.edu.pe" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)}/>
        {method === 'password' ? <>
          <label htmlFor="auth-password">Contraseña</label>
          <input id="auth-password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)}/>
          <button className="button" disabled={pending}>{pending ? 'Ingresando…' : 'Iniciar sesión'}</button>
        </> : <button className="button" disabled={pending}><Mail size={16}/> Enviar código</button>}
      </form>}
      {(error || blocked) && <p role="alert" className="notice">{error || 'La cuenta debe tener un correo institucional verificado.'}</p>}
      {configured && <button type="button" className="button secondary" disabled={pending} onClick={() => {
        setMethod(method === 'password' ? 'code' : 'password');
        if (teacher && isDemoTeacherEmail(email)) setEmail(method === 'password' ? '' : demoTeacherEmail);
        setSent(false);
        setCode('');
        setPassword('');
        setError('');
      }}>{method === 'password' ? 'Ingresar con un código por correo' : 'Ingresar con contraseña'}</button>}
      {teacher && user && <Link to={next} className="text-link">Continuar con {user.email}</Link>}
    </>}
    <div className="auth-teacher-link">
      {teacher ? <Link className="text-link" to="/acceso">Soy estudiante · Volver al acceso</Link>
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
  const [params] = useSearchParams();
  const teacher = params.get('desde') === 'docente';
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  if (loading) return <AuthCard title="Cuenta"><p role="status">Verificando sesión…</p></AuthCard>;
  if (!user) return <Navigate replace to={teacher ? '/docente/acceso' : '/acceso'}/>;

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get('password') ?? '');
    setError('');
    setNotice('');
    if (password !== fields.get('confirmation')) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setPending(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setError(error.code === 'reauthentication_needed'
          ? 'Vuelve a ingresar con un código de correo para guardar la contraseña.'
          : 'No se pudo guardar. Usa una contraseña nueva que cumpla los requisitos de seguridad del proyecto.');
      } else {
        form.reset();
        setNotice('Contraseña guardada. Ya puedes usarla para iniciar sesión.');
      }
    } catch {
      setError('No se pudo conectar al servicio de acceso.');
    } finally {
      setPending(false);
    }
  }

  return <AuthCard title="Tu cuenta">
    <p>{user.email}</p>
    <form className="functional-form" onSubmit={savePassword}>
      <label>Nueva contraseña<input name="password" type="password" autoComplete="new-password" required minLength={8}/></label>
      <label>Repite la contraseña<input name="confirmation" type="password" autoComplete="new-password" required minLength={8}/></label>
      <button className="button" disabled={pending}>Guardar contraseña</button>
    </form>
    <div className="actions"><Link to={teacher ? '/docente' : '/dashboard'} className="button secondary">Volver</Link>
      <button className="button secondary" disabled={pending} onClick={async () => { if (!await signOut()) setError('No se pudo cerrar la sesión.'); }}>Cerrar sesión</button></div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="notice">{error}</p>}
  </AuthCard>;
}

export function AuthRoutes() {
  return <Routes>
    <Route path="/acceso" element={<Login key="student"/>}/>
    <Route path="/docente/acceso" element={<Login key="teacher" teacher/>}/>
    <Route path={demoTeacherRoot + '/*'} element={<DemoTeacherRoute/>}/>
    <Route path="/docente/*" element={<Suspense fallback={<p role="status">Cargando portal docente…</p>}><TeacherPortal/></Suspense>}/>
    <Route path="/auth/callback" element={<AuthCallback/>}/>
    <Route path="/auth/qr" element={<Navigate replace to="/acceso"/>}/>
    <Route path="/cuenta" element={<Account/>}/>
    <Route path="/*" element={<Protected/>}/>
  </Routes>;
}

function DemoTeacherRoute() {
  if (!isDemoTeacherSignedIn()) return <Navigate replace to="/docente/acceso"/>;
  return <Suspense fallback={<p role="status">Cargando portal docente…</p>}><TeacherPortal demo/></Suspense>;
}
