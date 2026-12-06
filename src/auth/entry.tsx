import { lazy, Suspense, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../brand';
import { createRecoveryClient, supabase } from '../supabase';
import { isInstitutionalEmail, normalizeEmail, safeReturnPath } from './domain';
import { codeRequestError, passwordAccessError } from './errors';
import { useAuth } from './session';
import { PasswordForm } from './password';
import { demoTeacherEmail, demoTeacherRoot, isDemoTeacherEmail, isDemoTeacherSignedIn, signInDemoTeacher } from '../teacher/demo-access';

const TeacherPortal = lazy(() => import('../teacher/portal'));
const StudentPortal = lazy(() => import('../student-portal'));

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return <main className="auth-shell"><section className="card auth-card">
    <div className="auth-brand"><span className="brand-mark"><BrandMark/></span><div><strong>ADAM IA</strong><small>Universidad Ricardo Palma</small></div></div>
    <h1>{title}</h1>{children}
  </section></main>;
}

function Protected() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <AuthCard title="ADAM IA"><p role="status">Verificando sesión…</p></AuthCard>;
  if (!user) return <Navigate replace to={`/acceso?next=${encodeURIComponent(location.pathname + location.search)}`}/>;
  return <Suspense fallback={<AuthCard title="ADAM IA"><p role="status">Cargando espacio académico…</p></AuthCard>}>
    <StudentPortal key={user.id} user={user}/>
  </Suspense>;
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
      {configured && <Link to={teacher ? '/docente/recuperar' : '/recuperar'} className="text-link">¿Olvidaste tu contraseña?</Link>}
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
  const demo = params.get('desde') === 'demo' && isDemoTeacherSignedIn();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  if (demo) return <AuthCard title="Perfil docente">
    <p>{demoTeacherEmail}</p>
    <p>La cuenta de prueba usa una contraseña preconfigurada. En una cuenta institucional puedes crear o cambiar tu contraseña desde el perfil.</p>
    <Link to={demoTeacherRoot} className="button secondary">Volver al portal docente</Link>
  </AuthCard>;
  if (loading) return <AuthCard title="Cuenta"><p role="status">Verificando sesión…</p></AuthCard>;
  if (!user) return <Navigate replace to={teacher ? '/docente/acceso' : '/acceso'}/>;

  return <AuthCard title="Tu cuenta">
    <p>{user.email}</p>
    <h2>Crear o cambiar contraseña</h2>
    {supabase && <PasswordForm key={user.id} client={supabase} onPending={value => {
      setPending(value);
      if (value) setNotice('');
    }} onSaved={() => setNotice('Contraseña guardada. Ya puedes usarla para iniciar sesión.')}/>}
    <Link className="text-link" to={teacher ? '/docente/recuperar' : '/recuperar'}>Recuperar contraseña por correo</Link>
    <div className="actions"><Link to={teacher ? '/docente' : '/configuracion'} className="button secondary">Volver</Link>
      <button className="button secondary" disabled={pending} onClick={async () => { if (!await signOut()) setError('No se pudo cerrar la sesión.'); }}>Cerrar sesión</button></div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="notice">{error}</p>}
  </AuthCard>;
}

function RecoverPassword({ teacher = false }: { teacher?: boolean }) {
  const [client] = useState(createRecoveryClient);
  const [stage, setStage] = useState<'email' | 'code' | 'password' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [lastSent, setLastSent] = useState(0);
  const access = teacher ? '/docente/acceso' : '/acceso';

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    if (!client || pending) return;
    const address = normalizeEmail(email);
    if (!isInstitutionalEmail(address)) { setError('Usa tu correo institucional @urp.edu.pe.'); return; }
    if (isDemoTeacherEmail(address)) { setError('Usa el correo de tu cuenta institucional.'); return; }
    if (Date.now() - lastSent < 60_000) { setError('Espera un minuto antes de pedir otro código.'); return; }
    setPending(true);
    setError('');
    try {
      // Reuse the institutional OTP email template, with sign-up disabled.
      const { error } = await client.auth.signInWithOtp({ email: address, options: { shouldCreateUser: false } });
      if (error && !['otp_disabled', 'signup_disabled', 'user_not_found'].includes(error.code || '')) setError(codeRequestError(error));
      else { setEmail(address); setCode(''); setLastSent(Date.now()); setStage('code'); }
    } catch { setError('No se pudo conectar al servicio de acceso.'); }
    finally { setPending(false); }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    if (!client || pending || !/^\d{6,8}$/.test(code)) return;
    setPending(true);
    setError('');
    try {
      const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
      if (error || !data.session || !data.user?.email_confirmed_at || normalizeEmail(data.user.email || '') !== email) {
        setError('El código es incorrecto o caducó. Revisa el correo y solicita otro si hace falta.');
      } else setStage('password');
    } catch { setError('No se pudo conectar al servicio de acceso.'); }
    finally { setPending(false); }
  }

  return <AuthCard title={stage === 'password' ? 'Elige tu nueva contraseña' : 'Recuperar contraseña'}>
    {!client && <p role="status">El acceso institucional aún no está configurado.</p>}
    {client && stage === 'email' && <form className="functional-form" onSubmit={requestCode}>
      <p>Te enviaremos un código de verificación a tu correo institucional.</p>
      <label>Correo institucional<input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)}/></label>
      <button className="button" disabled={pending}><Mail size={16}/> Enviar código</button>
    </form>}
    {client && stage === 'code' && <form className="functional-form" onSubmit={verifyCode}>
      <p role="status">Si el correo {email} tiene una cuenta, recibirás un código. Revisa también el correo no deseado.</p>
      <label>Código de verificación<input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,8}" maxLength={8} required value={code}
        onChange={event => setCode(event.target.value.replace(/\D/g, ''))}/></label>
      <button className="button" disabled={pending}>Verificar código</button>
      <div className="actions">
        <button type="button" className="button secondary" disabled={pending} onClick={requestCode}>Reenviar código</button>
        <button type="button" className="button secondary" disabled={pending} onClick={() => { setError(''); setStage('email'); }}>Cambiar correo</button>
      </div>
    </form>}
    {client && stage === 'password' && <PasswordForm client={client} onSaved={async () => {
      await client.auth.signOut({ scope: 'global' }).catch(() => null);
      const session = await supabase?.auth.getSession().catch(() => null);
      if (session?.data.session?.user.email?.toLowerCase() === email) {
        await supabase?.auth.signOut({ scope: 'local' }).catch(() => null);
      }
      setStage('done');
    }}/>}
    {stage === 'done' && <p role="status">Contraseña actualizada. Ya puedes iniciar sesión con tu nueva contraseña.</p>}
    {error && <p role="alert" className="notice">{error}</p>}
    <Link to={access} className="text-link">Volver a iniciar sesión</Link>
  </AuthCard>;
}

export function AuthRoutes() {
  return <Routes>
    <Route path="/acceso" element={<Login key="student"/>}/>
    <Route path="/docente/acceso" element={<Login key="teacher" teacher/>}/>
    <Route path="/recuperar" element={<RecoverPassword key="student"/>}/>
    <Route path="/docente/recuperar" element={<RecoverPassword key="teacher" teacher/>}/>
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
