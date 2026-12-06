import { lazy, Suspense, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../brand';
import { createRecoveryClient, supabase } from '../supabase';
import { isInstitutionalEmail, normalizeEmail, safeReturnPath } from './domain';
import { codeRequestError, passwordAccessError } from './errors';
import { useAuth, type PortalRole } from './session';
import { PasswordForm } from './password';

const TeacherPortal = lazy(() => import('../teacher/portal'));
const StudentPortal = lazy(() => import('../student-portal'));

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return <main className="auth-shell"><section className="card auth-card">
    <div className="auth-brand"><span className="brand-mark"><BrandMark/></span><div><strong>ADAM IA</strong><small>Universidad Ricardo Palma</small></div></div>
    <h1>{title}</h1>{children}
  </section></main>;
}

const portalHome = (role: PortalRole) => role === 'teacher' ? '/docente' : '/dashboard';

function RoleUnavailable() {
  const { retryRole } = useAuth();
  return <AuthCard title="Acceso temporalmente no disponible">
    <p role="alert">No se pudo verificar tu rol con Supabase.</p>
    <button type="button" className="button" onClick={retryRole}>Reintentar</button>
  </AuthCard>;
}

function PortalMismatch({ role }: { role: PortalRole }) {
  const { signOut } = useAuth();
  const [error, setError] = useState(false);
  return <AuthCard title={role === 'student' ? 'Acceso docente pendiente' : 'Acceso estudiantil restringido'}>
    <p role="alert">{role === 'student' ? 'Tu cuenta institucional está verificada. El administrador debe autorizar el rol docente para acceder a ese portal.'
      : 'Tu cuenta institucional tiene acceso al portal docente.'}</p>
    <Link className="button" to={portalHome(role)}>{role === 'teacher' ? 'Ir al portal docente' : 'Ir al portal estudiantil'}</Link>
    <button type="button" className="button secondary" onClick={async () => setError(!await signOut())}>Usar otra cuenta</button>
    {error && <p role="alert" className="notice">No se pudo cerrar la sesión. Inténtalo de nuevo.</p>}
  </AuthCard>;
}

function PortalChoice() {
  const { role, loading, roleError } = useAuth();
  if (loading) return <AuthCard title="ADAM IA"><p role="status">Verificando sesión…</p></AuthCard>;
  if (roleError) return <RoleUnavailable/>;
  if (role) return <Navigate replace to={portalHome(role)}/>;
  return <AuthCard title="Ingresa a AdamIA">
    <div className="functional-form">
      <Link to="/acceso" className="button">Soy estudiante</Link>
      <Link to="/docente/acceso" className="button secondary">Soy docente</Link>
    </div>
  </AuthCard>;
}

function Protected({ teacher = false }: { teacher?: boolean }) {
  const { user, role, roleError, loading } = useAuth();
  const location = useLocation();
  if (loading) return <AuthCard title="ADAM IA"><p role="status">Verificando sesión…</p></AuthCard>;
  if (roleError) return <RoleUnavailable/>;
  if (teacher && !user) return <Navigate replace to="/docente/acceso"/>;
  if (!user) return <Navigate replace to={`/acceso?next=${encodeURIComponent(location.pathname + location.search)}`}/>;
  if (role !== (teacher ? 'teacher' : 'student')) return role ? <PortalMismatch role={role}/> : <RoleUnavailable/>;
  return <Suspense fallback={<AuthCard title="ADAM IA"><p role="status">Cargando espacio académico…</p></AuthCard>}>
    {teacher ? <TeacherPortal key={user.id} user={user}/> : <StudentPortal key={user.id} user={user}/>}
  </Suspense>;
}

function Login({ teacher = false }: { teacher?: boolean }) {
  const [params] = useSearchParams();
  const { role, roleError, loading, blocked } = useAuth();
  const next = teacher ? '/docente' : safeReturnPath(params.get('next'), location.origin);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [method, setMethod] = useState<'password' | 'code'>('password');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [lastSent, setLastSent] = useState(0);
  if (loading) return <AuthCard title="Ingresar"><p role="status">Verificando sesión y rol…</p></AuthCard>;
  if (roleError) return <RoleUnavailable/>;
  if (role) return role === (teacher ? 'teacher' : 'student') ? <Navigate replace to={next}/> : <PortalMismatch role={role}/>;
  const configured = supabase;
  const domainError = normalizeEmail(email).endsWith('@uro.edu.pe')
    ? 'Revisa el correo: el dominio institucional es @urp.edu.pe.'
    : 'Usa tu correo institucional @urp.edu.pe.';

  async function loginWithPassword(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError('');
    if (!isInstitutionalEmail(email)) { setError(domainError); return; }
    if (!configured) { setError('El servicio de acceso institucional no está configurado.'); return; }
    setPending(true);
    try {
      const { error } = await configured.auth.signInWithPassword({ email: normalizeEmail(email), password });
      if (error) setError(passwordAccessError(error));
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
    } catch {
      setError('No se pudo conectar al servicio de acceso.');
    } finally {
      setPending(false);
    }
  }

  return <AuthCard title={teacher ? 'Ingresa a tu espacio docente' : 'Ingresa a tu espacio académico'}>
    <p>{teacher ? 'Acompaña a tus estudiantes con tu cuenta institucional ' : 'Accede con tu cuenta institucional '}<strong>@urp.edu.pe</strong>.</p>
    {!configured ? <p role="status" className="notice">Supabase aún no está configurado para este entorno.</p> : <>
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
      <button type="button" className="button secondary" disabled={pending} onClick={() => {
        setMethod(method === 'password' ? 'code' : 'password');
        setSent(false);
        setCode('');
        setPassword('');
        setError('');
      }}>{method === 'password' ? 'Ingresar con un código por correo' : 'Ingresar con contraseña'}</button>
      <Link to={teacher ? '/docente/recuperar' : '/recuperar'} className="text-link">¿Olvidaste tu contraseña?</Link>
    </>}
    <div className="auth-teacher-link">
      <Link className="text-link" to="/">Cambiar tipo de acceso</Link>
    </div>
  </AuthCard>;
}

function AuthCallback() {
  const { role, roleError, loading, blocked } = useAuth();
  if (loading) return <AuthCard title="Verificando sesión"><p role="status">Finalizando el acceso…</p></AuthCard>;
  if (roleError) return <RoleUnavailable/>;
  if (role) return <Navigate replace to={portalHome(role)}/>;
  return <AuthCard title="Acceso sin completar">
    <p role="alert">{blocked ? 'Selecciona tu cuenta institucional verificada @urp.edu.pe.' : 'Solicita un código en AdamIA para volver a ingresar.'}</p>
    <Link to="/acceso" className="button"><ArrowRight size={17}/> Volver a ingresar</Link>
  </AuthCard>;
}

function Account() {
  const { user, role, roleError, loading, signOut } = useAuth();
  const [params] = useSearchParams();
  const teacher = role === 'teacher';
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  if (loading) return <AuthCard title="Cuenta"><p role="status">Verificando sesión…</p></AuthCard>;
  if (roleError) return <RoleUnavailable/>;
  if (!user) return <Navigate replace to={params.get('desde') === 'docente' ? '/docente/acceso' : '/acceso'}/>;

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
    if (Date.now() - lastSent < 60_000) { setError('Espera un minuto antes de pedir otro código.'); return; }
    setPending(true);
    setError('');
    try {
      const { error } = await client.auth.resetPasswordForEmail(address);
      if (error && error.code !== 'user_not_found') setError(codeRequestError(error));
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
      const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'recovery' });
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
    <Route path="/" element={<PortalChoice/>}/>
    <Route path="/acceso" element={<Login key="student"/>}/>
    <Route path="/docente/acceso" element={<Login key="teacher" teacher/>}/>
    <Route path="/recuperar" element={<RecoverPassword key="student"/>}/>
    <Route path="/docente/recuperar" element={<RecoverPassword key="teacher" teacher/>}/>
    <Route path="/docente/demo/*" element={<Navigate replace to="/docente"/>}/>
    <Route path="/docente/*" element={<Protected teacher/>}/>
    <Route path="/auth/callback" element={<AuthCallback/>}/>
    <Route path="/auth/qr" element={<Navigate replace to="/acceso"/>}/>
    <Route path="/cuenta" element={<Account/>}/>
    <Route path="/*" element={<Protected/>}/>
  </Routes>;
}
