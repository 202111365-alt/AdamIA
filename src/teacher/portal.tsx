import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, Bell, BookOpen, CheckCircle2, ClipboardList, GraduationCap, LayoutDashboard, LogOut, Moon, Plus, RefreshCw, Search, Settings2, ShieldCheck, Sparkles, Sun, Users } from 'lucide-react';
import { useAuth } from '../auth/session';
import { analyzeRisk, defaultRules, reconcileAlerts, statusLabels, validateRecord, validateRules, type CaseStatus, type Risk, type RiskRules, type StudentRecord, type TeacherAlert, type TeacherData } from './domain';
import { demoEmail, demoPassword, demoSignedIn, readDemo, signInDemo, signOutDemo, writeDemo } from './demo';
import { loadTeacher, saveTeacherFollowup, saveTeacherRecord, saveTeacherRules } from './repository';
import { courseHref, courseKey, dataForCourse, studentHref, summarizeCourses } from './domain';
import { useTeacherTheme } from './theme';
import TeacherAssistant, { type TeacherAssistantMessage } from './assistant';
import './teacher.css';

const riskLabels: Record<Risk, string> = { alto: 'Riesgo alto', medio: 'Riesgo medio', bajo: 'Sin indicadores' };
const dateTime = (value: string) => new Date(value).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('es-PE', { dateStyle: 'medium' });
const initials = (name: string) => name.split(' ').slice(0, 2).map(word => word[0]).join('');
function RiskBadge({ level }: { level: Risk }) { return <span className={`teacher-risk ${level}`}><span/>{riskLabels[level]}</span>; }
function StatusBadge({ status }: { status: CaseStatus }) { return <span className={`teacher-status ${status}`}>{statusLabels[status]}</span>; }
function Empty({ children }: { children: ReactNode }) { return <div className="teacher-empty"><CheckCircle2 size={27}/><p>{children}</p></div>; }

export function TeacherDemoLogin() {
  const { theme } = useTeacherTheme();
  const [error, setError] = useState('');
  const navigate = useNavigate();
  if (demoSignedIn()) return <Navigate to="/docente/demo" replace/>;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (signInDemo(String(fields.get('email')), String(fields.get('password')))) navigate('/docente/demo');
    else setError('Usa el correo y la contraseña de demostración indicados abajo.');
  }
  return <main className="auth-shell teacher-auth" data-theme={theme}><section className="card auth-card teacher-login">
    <div className="auth-brand"><span className="brand-mark"><GraduationCap/></span><strong>ADAM IA · Docentes</strong></div>
    <span className="teacher-eyebrow">ENTORNO DE DEMOSTRACIÓN</span><h1>Un espacio para acompañar.</h1>
    <p>Explora el análisis de riesgo y el seguimiento docente con estudiantes ficticios.</p>
    <form className="functional-form" onSubmit={submit}>
      <label htmlFor="demo-email">Correo de prueba</label><input id="demo-email" name="email" type="email" required autoComplete="username" defaultValue={demoEmail}/>
      <label htmlFor="demo-password">Contraseña de prueba</label><input id="demo-password" name="password" type="password" required autoComplete="current-password"/>
      <button className="button" type="submit">Entrar a la demostración</button>
    </form>
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="teacher-demo-credentials"><strong>Credenciales de prueba</strong><code>{demoEmail}</code><code>{demoPassword}</code><p>Solo sirven para esta demostración. Los cambios se guardan en este navegador.</p></div>
    <Link className="text-link" to="/docente/acceso">Volver al acceso docente real</Link>
  </section></main>;
}

export default function TeacherPortal({ demo = false }: { demo?: boolean }) {
  const { theme, setTheme } = useTeacherTheme();
  const location = useLocation();
  const { user, loading, signOut } = useAuth();
  const [data, setData] = useState<TeacherData | null>(null);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(false);
  const [course, setCourse] = useState('');
  const [assistantMessages, setAssistantMessages] = useState<TeacherAssistantMessage[]>([]);
  const navigate = useNavigate();
  const root = demo ? '/docente/demo' : '/docente';
  const showCourseFilter = location.pathname === root || location.pathname === root + '/' || location.pathname === root + '/alertas' || location.pathname === root + '/seguimiento';
  const teacherId = demo ? 'demo-teacher' : user?.id;
  const refresh = useCallback(async () => {
    if (demo) { setData(readDemo()); return; }
    if (!user) return;
    const result = await loadTeacher(user.id);
    if (!mounted.current) return;
    setDenied(result === null);
    setData(result);
  }, [demo, user?.id]);

  useEffect(() => {
    mounted.current = true;
    if (demo && !demoSignedIn()) return () => { mounted.current = false; };
    const reload = () => {
      if (!busy.current) void refresh().catch(() => {
        if (mounted.current) setError('No se pudo cargar el portal docente. Revisa la conexión y que la migración del módulo esté aplicada en Supabase.');
      });
    };
    reload();
    window.addEventListener('focus', reload);
    const timer = window.setInterval(reload, 30000);
    return () => { mounted.current = false; window.removeEventListener('focus', reload); clearInterval(timer); };
  }, [demo, refresh]);

  async function mutate(operation: () => Promise<void>, demoChange: (current: TeacherData) => TeacherData) {
    if (busy.current || !data) return false;
    busy.current = true; setPending(true); setError(''); setNotice('');
    let saved = false;
    try {
      if (demo) { const next = demoChange(data); writeDemo(next); setData(next); }
      else { await operation(); saved = true; await refresh(); }
      setNotice('Cambios guardados. El análisis y las alertas están actualizados.');
      return true;
    } catch (reason) {
      const code = typeof reason === 'object' && reason && 'code' in reason ? reason.code : '';
      setError(saved ? 'El cambio se guardó, pero no se pudo actualizar la vista. Pulsa Actualizar.'
        : code === '23505' ? 'Este correo ya está registrado en ese curso. Edita el registro existente.'
        : reason instanceof Error ? reason.message : 'No se pudo guardar. Revisa la conexión y tus permisos docentes.');
      return saved;
    } finally { busy.current = false; setPending(false); }
  }
  async function saveRecord(input: Omit<StudentRecord, 'teacher_id' | 'updated_at'>) {
    try { validateRecord(input); } catch (reason) { setError((reason as Error).message); return false; }
    if (!teacherId) return false;
    const record = { ...input, name: input.name.trim(), course: input.course.trim(), email: input.email.trim().toLowerCase(), teacher_id: teacherId, updated_at: new Date().toISOString() };
    return mutate(() => saveTeacherRecord(record), current => {
      if (current.records.some(row => row.id !== record.id && row.email.toLowerCase() === record.email && row.course.trim().toLowerCase() === record.course.toLowerCase())) throw new Error('Este correo ya está registrado en ese curso.');
      return reconcileAlerts({ ...current, records: [...current.records.filter(row => row.id !== record.id), record] });
    });
  }
  async function saveRules(rules: RiskRules) {
    try { validateRules(rules); } catch (reason) { setError((reason as Error).message); return false; }
    if (!teacherId) return false;
    return mutate(() => saveTeacherRules(teacherId, rules), current => reconcileAlerts({ ...current, rules }));
  }
  async function saveFollowup(alert: TeacherAlert, comment: string, action: string, due: string | null, status: CaseStatus) {
    if (!comment.trim() || !action.trim()) { setError('Completa el comentario y la acción de apoyo.'); return false; }
    return mutate(() => saveTeacherFollowup(alert.id, comment, action, due, status), current => {
      if (alert.level === 'bajo' && status !== 'resuelto') throw new Error('Este caso ya no tiene indicadores de riesgo.');
      const now = new Date().toISOString();
      return { ...current, alerts: current.alerts.map(row => row.id === alert.id ? { ...row, status, updated_at: now } : row),
        followups: [{ id: crypto.randomUUID(), teacher_id: 'demo-teacher', alert_id: alert.id, comment: comment.trim(), action: action.trim(), due_on: due, status, created_at: now }, ...current.followups] };
    });
  }

  if (demo && !demoSignedIn()) return <Navigate to="/docente/demo/acceso" replace/>;
  if (!demo && loading) return <main className="auth-shell"><p role="status">Verificando acceso docente…</p></main>;
  if (!demo && !user) return <Navigate to="/docente/acceso" replace/>;
  if (denied || !data) return <main className="auth-shell"><section className="card auth-card">
    <ShieldCheck size={30}/><h1>{denied ? 'Acceso docente pendiente' : error ? 'Portal no disponible' : 'Cargando portal docente…'}</h1>
    <p role={error ? 'alert' : 'status'}>{denied ? 'Tu cuenta está verificada, pero el administrador debe autorizar tu rol docente para acceder al padrón y a las alertas.' : error}</p>
    <Link to="/docente/demo/acceso" className="button">Probar con datos ficticios</Link><Link to="/acceso" className="text-link">Volver al espacio de estudiante</Link>
    {error && <button className="button secondary" onClick={() => { setError(''); void refresh().catch(() => setError('No se pudo cargar el portal. Revisa la conexión y la migración docente.')); }}>Reintentar</button>}
  </section></main>;

  const records = data.records.filter(row => !course || row.course === course);
  const ids = new Set(records.map(row => row.id));
  const alerts = data.alerts.filter(row => ids.has(row.record_id));
  const active = alerts.filter(row => row.status !== 'resuelto');
  const courses = [...new Set(data.records.map(row => row.course))].sort();
  const selectedData = { ...data, records, alerts, followups: data.followups.filter(row => alerts.some(alert => alert.id === row.alert_id)) };
  const navItems = [
    { path: '', label: 'Resumen', icon: LayoutDashboard }, { path: '/cursos', label: 'Mis cursos', icon: BookOpen },
    { path: '/asistente', label: 'Asistente IA', icon: Sparkles },
    { path: '/alertas', label: 'Alertas de riesgo', icon: Bell }, { path: '/seguimiento', label: 'Seguimiento', icon: ClipboardList },
    { path: '/parametros', label: 'Parámetros', icon: Settings2 },
  ];
  async function logout() {
    if (demo) { signOutDemo(); navigate('/docente/demo/acceso'); }
    else if (await signOut()) navigate('/docente/acceso');
    else setError('No se pudo cerrar la sesión. Inténtalo de nuevo.');
  }
  return <div className="teacher-app" data-theme={theme}>
    <a className="skip-link" href="#teacher-content">Saltar al contenido</a>
    <aside className="teacher-sidebar">
      <Link className="brand" to={root}><span className="brand-mark"><GraduationCap/></span><span><strong>ADAM <span>IA</span></strong><small>Espacio docente</small></span></Link>
      <span className="teacher-eyebrow">ACOMPAÑAMIENTO ACADÉMICO</span>
      <nav aria-label="Navegación docente">{navItems.map(({ path, label, icon: Icon }) => <NavLink key={path} to={root + path} end={!path}><Icon size={19}/><span>{label}</span>{path === '/alertas' && active.length > 0 && <b className="teacher-count">{active.length}</b>}</NavLink>)}</nav>
      {!demo && <div className="teacher-sidebar-note"><ShieldCheck size={20}/><p>Solo ves los registros del padrón que administras.</p></div>}
      <button className="teacher-logout" onClick={logout}><LogOut size={17}/> Cerrar sesión</button>
    </aside>
    <div className="teacher-workspace">
      <header className="teacher-topbar"><span><BookOpen size={17}/> Portal docente <span className="muted">/ 2026-II</span></span><div>
        <div className="teacher-theme-switch" role="group" aria-label="Apariencia del portal docente">
          <button type="button" aria-label="Modo claro" aria-pressed={theme === 'light'} onClick={() => setTheme('light')} title="Modo claro"><Sun size={16}/><span>Claro</span></button>
          <button type="button" aria-label="Modo oscuro" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')} title="Modo oscuro"><Moon size={16}/><span>Oscuro</span></button>
        </div>
        <Link to={root + '/alertas'} className="teacher-notifications" aria-label={`Ver alertas: ${active.length} activas`}><Bell size={20}/>{active.length > 0 && <b>{active.length}</b>}</Link>
        <span className="avatar" aria-label="Perfil docente">{demo ? 'DP' : initials(user?.email || 'Docente')}</span><span className="teacher-profile"><strong>{demo ? 'Docente de prueba' : user?.email}</strong><small>{demo ? 'Demostración local' : 'Docente autorizado'}</small></span>
      </div></header>
      <main id="teacher-content" className="teacher-main">
        <div className="teacher-toolbar">{showCourseFilter ? <label>Curso<select aria-label="Filtrar por curso" value={course} onChange={event => setCourse(event.target.value)}><option value="">Todos mis cursos</option>{courses.map(name => <option key={name}>{name}</option>)}</select></label> : <span className="teacher-course-context"><BookOpen size={17}/> Acompañamiento por curso</span>}<button className="button secondary" disabled={pending} onClick={() => { setError(''); void refresh().then(() => setNotice('Información actualizada.')).catch(() => setError('No se pudo actualizar. Revisa tu conexión.')); }}><RefreshCw size={15}/> Actualizar</button></div>
        {error && <div className="notice teacher-message" role="alert">{error}<button onClick={() => setError('')} aria-label="Cerrar error">×</button></div>}
        {notice && <div className="teacher-success" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Cerrar aviso">×</button></div>}
        <Routes>
          <Route index element={<Overview data={selectedData} root={root}/>}/>
          <Route path="cursos" element={<TeacherCourses data={data} root={root} pending={pending} onSave={saveRecord}/>}/>
          <Route path="cursos/:courseKey" element={<CourseStudents data={data} root={root} pending={pending} onSave={saveRecord}/>}/>
          <Route path="cursos/:courseKey/alertas" element={<CourseStudents data={data} root={root} pending={pending} onSave={saveRecord} section="alertas"/>}/>
          <Route path="cursos/:courseKey/seguimiento" element={<CourseStudents data={data} root={root} pending={pending} onSave={saveRecord} section="seguimiento"/>}/>
          <Route path="cursos/:courseKey/estudiantes/:id" element={<StudentDetail data={data} root={root} pending={pending} onSave={saveRecord} onFollowup={saveFollowup}/>}/>
          <Route path="estudiantes" element={<Navigate to={root + '/cursos'} replace/>}/>
          <Route path="estudiantes/:id" element={<LegacyStudentLink data={data} root={root}/>}/>
          <Route path="alertas" element={<Alerts data={selectedData} root={root}/>}/>
          <Route path="seguimiento" element={<Followups data={selectedData} root={root}/>}/>
          <Route path="asistente" element={<TeacherAssistant data={data} root={root} demo={demo} messages={assistantMessages} setMessages={setAssistantMessages}/>}/>
          <Route path="parametros" element={<Rules rules={data.rules} pending={pending} onSave={saveRules}/>}/>
          <Route path="*" element={<Navigate to={root} replace/>}/>
        </Routes>
      </main>
    </div>
  </div>;
}

function Heading({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children?: ReactNode }) {
  return <div className="teacher-heading"><div><p className="teacher-eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}
function Overview({ data, root }: { data: TeacherData; root: string }) {
  const active = data.alerts.filter(row => row.status !== 'resuelto');
  const metrics = [
    { label: 'Estudiantes por curso', value: data.records.length, icon: Users, path: '/cursos', color: 'cyan' },
    { label: 'Alertas pendientes', value: active.filter(row => row.status === 'pendiente').length, icon: Bell, path: '/alertas', color: 'amber' },
    { label: 'En seguimiento', value: active.filter(row => row.status === 'en_seguimiento').length, icon: Activity, path: '/seguimiento', color: 'violet' },
    { label: 'Casos resueltos', value: data.alerts.filter(row => row.status === 'resuelto').length, icon: CheckCircle2, path: '/seguimiento', color: 'lime' },
  ];
  const urgent = [...active].sort((a, b) => Number(b.level === 'alto') - Number(a.level === 'alto')).slice(0, 4);
  const levels: Risk[] = ['alto', 'medio', 'bajo'];
  return <div className="teacher-flow">
    <Heading eyebrow="UNA MIRADA A TUS ESTUDIANTES" title="Acompañar a tiempo cambia todo." description="Identifica señales, prioriza casos y convierte cada alerta en una acción de apoyo."/>
    <section className="teacher-hero"><div><span className="teacher-eyebrow">DE LA INFORMACIÓN A LA ACCIÓN</span><h2>Detecta. Comprende.<br/>Acompaña.</h2><p>Las señales académicas orientan tu intervención. Cada estudiante tiene una historia que merece seguimiento.</p><Link className="button" to={root + '/alertas'}>Revisar alertas <Bell size={16}/></Link></div>
      <ol className="teacher-stages">{[{ title: 'Datos', text: 'Notas, faltas y tardanzas', icon: ClipboardList }, { title: 'Análisis', text: 'Reglas claras y editables', icon: Activity }, { title: 'Alerta', text: 'Casos que necesitan atención', icon: Bell }, { title: 'Seguimiento', text: 'Tu intervención y sus avances', icon: CheckCircle2 }].map(({ title, text, icon: Icon }) => <li key={title}><span><Icon size={21}/></span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol>
    </section>
    <div className="teacher-metrics">{metrics.map(({ label, value, icon: Icon, path, color }) => <Link to={root + path} className="teacher-metric card" key={label}><span className={`metric-icon ${color}`}><Icon size={20}/></span><strong>{value}</strong><span>{label}</span></Link>)}</div>
    <div className="teacher-columns"><section className="card"><div className="section-head"><h2>Prioridad de atención</h2><Link className="text-link" to={root + '/alertas'}>Ver todas</Link></div>
      {urgent.length ? urgent.map(alert => <AlertRow key={alert.id} alert={alert} data={data} root={root}/>) : <Empty>No hay alertas activas en este curso.</Empty>}</section>
      <section className="card"><div className="section-head"><h2>Panorama de riesgo</h2><Activity size={19}/></div><p className="teacher-subtitle">Indicadores actuales, incluso si un caso ya fue atendido.</p>
        <div className="teacher-risk-chart">{levels.map(level => { const count = data.records.filter(row => analyzeRisk(row, data.rules).level === level).length; return <div key={level}><div><RiskBadge level={level}/><strong>{count}</strong></div><div className="teacher-bar"><span className={level} style={{ width: `${data.records.length ? count / data.records.length * 100 : 0}%` }}/></div></div>; })}</div>
        <p className="teacher-footnote">Alto: dos o más señales. Medio: una señal. Sin indicadores: ninguna señal con los datos disponibles.</p></section></div>
  </div>;
}

type RecordInput = Omit<StudentRecord, 'teacher_id' | 'updated_at'>;
type SaveRecord = (input: RecordInput) => Promise<boolean>;
function RecordForm({ record, fixedCourse, pending, onSave, onCancel }: { record?: StudentRecord; fixedCourse?: string; pending: boolean; onSave: SaveRecord; onCancel: () => void }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await onSave({ id: record?.id || crypto.randomUUID(), name: String(form.get('name')).trim(), email: String(form.get('email')).trim().toLowerCase(),
      course: fixedCourse || String(form.get('course')).trim(), grade: form.get('grade') === '' ? null : Number(form.get('grade')), sessions: Number(form.get('sessions')),
      absences: Number(form.get('absences')), late: Number(form.get('late')) });
    if (ok) onCancel();
  }
  return <section className="card teacher-editor"><h2>{record ? 'Actualizar datos académicos' : 'Registrar estudiante'}</h2><p className="teacher-subtitle">Datos de tu curso. No se crea una cuenta ni se envían invitaciones.</p>
    <form className="functional-form teacher-form" onSubmit={submit}>
      <label>Nombre completo<input name="name" required maxLength={120} defaultValue={record?.name}/></label>
      <label>Correo institucional<input name="email" type="email" required maxLength={254} placeholder="estudiante@urp.edu.pe" defaultValue={record?.email}/></label>
      <label className="teacher-form-wide">Curso y sección<input name="course" required maxLength={120} placeholder="Ej. Estadística · Grupo 03" defaultValue={fixedCourse || record?.course} readOnly={Boolean(fixedCourse)}/></label>
      <label>Nota actual (0–20)<input name="grade" type="number" min="0" max="20" step="0.01" placeholder="Sin evaluar" defaultValue={record?.grade ?? ''}/></label>
      <label>Clases dictadas<input name="sessions" type="number" required min="0" max="1000" defaultValue={record?.sessions ?? 0}/></label>
      <label>Faltas<input name="absences" type="number" required min="0" max="1000" defaultValue={record?.absences ?? 0}/></label>
      <label>Tardanzas<input name="late" type="number" required min="0" max="1000" defaultValue={record?.late ?? 0}/></label>
      <p className="teacher-form-wide teacher-footnote">Registra cada clase como asistencia puntual, falta o tardanza. Al guardar se recalculan el riesgo y la alerta.</p>
      <div className="teacher-actions teacher-form-wide"><button className="button" disabled={pending}>Guardar y analizar</button><button type="button" className="button secondary" disabled={pending} onClick={onCancel}>Cancelar</button></div>
    </form></section>;
}
function TeacherCourses({ data, root, pending, onSave }: { data: TeacherData; root: string; pending: boolean; onSave: SaveRecord }) {
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const courses = summarizeCourses(data);
  const visible = courses.filter(course => course.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="teacher-flow">
    <Heading eyebrow="TU ESPACIO DE ENSEÑANZA" title="Mis cursos" description="Cada curso, sus estudiantes y el acompañamiento que necesitan. Selecciona uno para comenzar."><button className="button" onClick={() => setAdding(true)}><Plus size={17}/> Registrar estudiante</button></Heading>
    {adding && <RecordForm pending={pending} onSave={onSave} onCancel={() => setAdding(false)}/>}
    <div className="teacher-courses-toolbar"><label className="teacher-search"><Search size={18}/><input aria-label="Buscar curso" value={search} placeholder="Buscar un curso o sección…" onChange={event => setSearch(event.target.value)}/></label><span>{courses.length} {courses.length === 1 ? 'curso' : 'cursos'}</span></div>
    <div className="teacher-courses-grid">{visible.map((course, index) => <Link className={`card teacher-course-card course-color-${index % 3}`} to={courseHref(root, course.name)} key={course.key}>
      <div className="teacher-course-card-top"><span className="teacher-course-symbol"><BookOpen size={26}/></span><span className="teacher-course-label">ESPACIO DEL CURSO</span></div>
      <h2>{course.name}</h2><p>Estudiantes y acompañamiento académico</p>
      <dl className="teacher-course-stats"><div><dt>Estudiantes</dt><dd>{course.students}</dd></div><div><dt>Alertas activas</dt><dd>{course.activeAlerts}</dd></div><div><dt>Promedio</dt><dd>{course.average === null ? '—' : course.average.toFixed(1)}<small>/20</small></dd></div></dl>
      <div className="teacher-course-card-footer"><span><Users size={15}/>{course.atRisk ? `${course.atRisk} con indicadores de riesgo` : 'Sin indicadores de riesgo'}</span><strong>Abrir curso</strong></div>
    </Link>)}</div>
    {!visible.length && <section className="card"><Empty>{courses.length ? 'No se encontraron cursos con ese nombre.' : 'Registra un estudiante e indica su curso para comenzar a organizar tu padrón.'}</Empty></section>}
  </div>;
}

function CourseStudents({ data, root, pending, onSave, section = 'estudiantes' }: { data: TeacherData; root: string; pending: boolean; onSave: SaveRecord; section?: 'estudiantes' | 'alertas' | 'seguimiento' }) {
  const { courseKey: key = '' } = useParams();
  const courseData = dataForCourse(data, key);
  const name = courseData.records[0]?.course.trim();
  if (!name) return <Empty>Este curso no está disponible. <Link className="text-link" to={root + '/cursos'}>Volver a mis cursos</Link></Empty>;
  const href = courseHref(root, name);
  return <div className="teacher-flow">
    <nav className="teacher-course-breadcrumb" aria-label="Ubicación en mis cursos"><Link className="text-link" to={root + '/cursos'}>Mis cursos</Link><span>/</span><span>{name}</span></nav>
    <nav className="teacher-course-tabs" aria-label="Secciones del curso"><NavLink end to={href}><Users size={16}/>Estudiantes</NavLink><NavLink to={href + '/alertas'}><Bell size={16}/>Alertas del curso</NavLink><NavLink to={href + '/seguimiento'}><ClipboardList size={16}/>Seguimiento</NavLink></nav>
    {section === 'estudiantes' ? <Students key={key} data={courseData} courseName={name} root={root} pending={pending} onSave={onSave}/>
      : section === 'alertas' ? <Alerts key={key} data={courseData} root={root}/> : <Followups data={courseData} root={root}/>}
  </div>;
}

function LegacyStudentLink({ data, root }: { data: TeacherData; root: string }) {
  const { id } = useParams();
  const record = data.records.find(row => row.id === id);
  return <Navigate to={record ? studentHref(root, record) : root + '/cursos'} replace/>;
}

function Students({ data, courseName, root, pending, onSave }: { data: TeacherData; courseName: string; root: string; pending: boolean; onSave: SaveRecord }) {
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [level, setLevel] = useState('');
  const rows = data.records.filter(row => `${row.name} ${row.email}`.toLowerCase().includes(search.toLowerCase()) && (!level || analyzeRisk(row, data.rules).level === level));
  return <div className="teacher-flow"><Heading eyebrow="ESTUDIANTES DEL CURSO" title={courseName} description="Consulta las notas y la asistencia, identifica riesgos y abre cada ficha para dar seguimiento."><button className="button" onClick={() => setAdding(true)}><Plus size={17}/> Registrar estudiante</button></Heading>
    {adding && <RecordForm fixedCourse={courseName} pending={pending} onSave={onSave} onCancel={() => setAdding(false)}/>}
    <section className="card"><div className="teacher-table-toolbar"><label className="teacher-search"><Search size={18}/><input aria-label="Buscar estudiante" placeholder="Buscar por nombre o correo…" value={search} onChange={event => setSearch(event.target.value)}/></label><select aria-label="Filtrar por riesgo" value={level} onChange={event => setLevel(event.target.value)}><option value="">Todos los niveles</option><option value="alto">Riesgo alto</option><option value="medio">Riesgo medio</option><option value="bajo">Sin indicadores</option></select><span>{rows.length} registros</span></div>
      <div className="teacher-table-wrap"><table className="teacher-table"><thead><tr><th>Estudiante</th><th>Nota</th><th>Faltas</th><th>Tardanzas</th><th>Riesgo</th><th><span className="sr-only">Detalle</span></th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><Link className="teacher-person" to={studentHref(root, row)}><span className="teacher-initials">{initials(row.name)}</span><span><strong>{row.name}</strong><small>{row.email}</small></span></Link></td><td><strong>{row.grade ?? '—'}</strong><small className="teacher-cell-note">/ 20</small></td><td>{row.absences} / {row.sessions}<small className="teacher-cell-note">{row.sessions ? Math.round(row.absences / row.sessions * 100) : 0} %</small></td><td>{row.late}</td><td><RiskBadge level={analyzeRisk(row, data.rules).level}/></td><td><Link className="text-link" to={studentHref(root, row)}>Ver ficha</Link></td></tr>)}</tbody></table></div>
      {!rows.length && <Empty>{data.records.length ? 'No se encontraron estudiantes con estos filtros.' : 'Registra el primer estudiante para comenzar el análisis.'}</Empty>}</section>
  </div>;
}
function AlertRow({ alert, data, root }: { alert: TeacherAlert; data: TeacherData; root: string }) {
  const record = data.records.find(row => row.id === alert.record_id);
  if (!record) return null;
  return <Link className="teacher-alert-row" to={studentHref(root, record)}><span className={`teacher-alert-icon ${alert.level}`}><Bell size={18}/></span><div><strong>{record.name}</strong><p>{record.course}</p><small>{alert.reasons.join(' · ') || 'Los indicadores volvieron al rango configurado.'}</small></div><div className="teacher-alert-meta"><RiskBadge level={alert.level}/><StatusBadge status={alert.status}/></div></Link>;
}
function Alerts({ data, root }: { data: TeacherData; root: string }) {
  const [status, setStatus] = useState('activas');
  const rows = [...data.alerts].filter(row => status === 'todas' || (status === 'activas' ? row.status !== 'resuelto' : row.status === status)).sort((a, b) => Number(b.level === 'alto') - Number(a.level === 'alto') || b.updated_at.localeCompare(a.updated_at));
  return <div className="teacher-flow"><Heading eyebrow="DETECTAR PARA ACOMPAÑAR" title="Alertas de riesgo" description="Las notas y la asistencia generan señales automáticas. Abre una ficha para intervenir."/>
    <div className="teacher-tabs" role="group" aria-label="Estado de alertas">{[['activas', 'Activas'], ['pendiente', 'Pendientes'], ['en_seguimiento', 'En seguimiento'], ['resuelto', 'Resueltas'], ['todas', 'Todas']].map(([value, label]) => <button key={value} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>)}</div>
    <section className="card"><div className="section-head"><h2>Bandeja de atención</h2><span className="muted">{rows.length} casos</span></div>{rows.map(row => <AlertRow key={row.id} alert={row} data={data} root={root}/>)}{!rows.length && <Empty>No hay alertas para este filtro.</Empty>}</section>
    <p className="teacher-footnote">Las alertas llegan a este panel y se actualizan cada 30 segundos o al pulsar Actualizar. Son señales de apoyo, no diagnósticos ni sanciones.</p>
  </div>;
}

type SaveFollowup = (alert: TeacherAlert, comment: string, action: string, due: string | null, status: CaseStatus) => Promise<boolean>;
function StudentDetail({ data, root, pending, onSave, onFollowup }: { data: TeacherData; root: string; pending: boolean; onSave: SaveRecord; onFollowup: SaveFollowup }) {
  const { id, courseKey: requestedCourse } = useParams();
  const record = data.records.find(row => row.id === id);
  const [editing, setEditing] = useState(false);
  if (!record) return <Empty>Este registro no está disponible. <Link className="text-link" to={root + '/cursos'}>Volver a mis cursos</Link></Empty>;
  if (requestedCourse !== courseKey(record.course)) return <Navigate to={studentHref(root, record)} replace/>;
  const risk = analyzeRisk(record, data.rules);
  const alert = data.alerts.find(row => row.record_id === record.id);
  const history = data.followups.filter(row => row.alert_id === alert?.id);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!alert) return;
    const formElement = event.currentTarget;
    const fields = new FormData(formElement);
    if (await onFollowup(alert, String(fields.get('comment')), String(fields.get('action')), String(fields.get('due')) || null, String(fields.get('status')) as CaseStatus)) formElement.reset();
  }
  return <div className="teacher-flow"><Link className="text-link" to={courseHref(root, record.course)}>Volver a estudiantes del curso</Link>
    <Heading eyebrow="FICHA DE ACOMPAÑAMIENTO" title={record.name} description={`${record.email} · ${record.course}`}><button className="button secondary" onClick={() => setEditing(!editing)}>Actualizar datos</button></Heading>
    {editing && <RecordForm key={record.id} record={record} pending={pending} onSave={onSave} onCancel={() => setEditing(false)}/>}
    <div className="teacher-detail-metrics">{[['Nota actual', record.grade === null ? 'Sin evaluar' : `${record.grade} / 20`], ['Faltas', `${record.absences} de ${record.sessions} clases`], ['Tardanzas', record.late], ['Asistencia puntual', `${Math.max(0, record.sessions - record.absences - record.late)} clases`]].map(([label, value]) => <div className="card" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <section className="card teacher-analysis"><div><span className="teacher-eyebrow">ANÁLISIS ACTUAL</span><h2>Señales que orientan tu apoyo</h2><p>Actualizado: {dateTime(record.updated_at)}</p></div><RiskBadge level={risk.level}/>
      <ul>{risk.reasons.length ? risk.reasons.map(reason => <li key={reason}>{reason}</li>) : <li>No se detectaron señales con los datos disponibles.{record.grade === null && ' Todavía no se ha registrado una nota.'}</li>}</ul>
      {alert && <div className="teacher-analysis-status">Estado de atención <StatusBadge status={alert.status}/>{alert.status === 'resuelto' && risk.level !== 'bajo' && <p>El docente cerró el caso; los indicadores académicos todavía muestran riesgo.</p>}</div>}
    </section>
    <div className="teacher-columns"><section className="card"><div className="section-head"><h2>Plan de acompañamiento</h2><ClipboardList size={19}/></div>
      {alert ? <form className="functional-form" onSubmit={submit}>
        <label>Comentario del profesor<textarea name="comment" rows={3} required maxLength={2000} placeholder="¿Qué observaste al conversar con el estudiante?"/></label>
        <label>Acción de apoyo<textarea name="action" rows={3} required maxLength={2000} placeholder="Ej. Tutoría de refuerzo y revisión de ejercicios el viernes."/></label>
        <label>Próxima revisión<input type="date" name="due"/></label>
        <label>Estado del caso<select name="status" defaultValue={alert.level === 'bajo' ? 'resuelto' : 'en_seguimiento'} key={alert.level}>
          {alert.level !== 'bajo' && <><option value="en_seguimiento">En seguimiento</option><option value="pendiente">Pendiente</option></>}<option value="resuelto">Resuelto</option>
        </select></label><button className="button" disabled={pending}>Guardar seguimiento</button>
      </form> : <Empty>El estudiante no tiene un caso de riesgo. Al detectarse una señal podrás registrar un plan de apoyo.</Empty>}
    </section><section className="card"><div className="section-head"><h2>Historial de seguimiento</h2><span className="muted">{history.length}</span></div>
      {history.map(entry => <article className="teacher-timeline" key={entry.id}><div><time>{dateTime(entry.created_at)}</time><StatusBadge status={entry.status}/></div><h3>Observación</h3><p>{entry.comment}</p><h3>Acción acordada</h3><p>{entry.action}</p>{entry.due_on && <small>Próxima revisión: {dateOnly(entry.due_on)}</small>}</article>)}
      {!history.length && <Empty>El primer seguimiento aparecerá aquí.</Empty>}
    </section></div>
  </div>;
}
function Followups({ data, root }: { data: TeacherData; root: string }) {
  return <div className="teacher-flow"><Heading eyebrow="EL APOYO CONTINÚA" title="Seguimiento docente" description="Comentarios, acciones y próximas revisiones de tus casos de acompañamiento."/>
    <section className="card">{[...data.followups].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(entry => {
      const alert = data.alerts.find(row => row.id === entry.alert_id);
      const record = data.records.find(row => row.id === alert?.record_id);
      if (!record) return null;
      return <article className="teacher-followup" key={entry.id}><div><Link className="text-link" to={studentHref(root, record)}>{record.name}</Link><p className="muted">{record.course} · {dateTime(entry.created_at)}</p></div><StatusBadge status={entry.status}/><p className="teacher-form-wide">{entry.comment}</p><div className="teacher-action-box teacher-form-wide"><strong>Acción de apoyo</strong><p>{entry.action}</p>{entry.due_on && <small>Revisión: {dateOnly(entry.due_on)}</small>}</div></article>;
    })}{!data.followups.length && <Empty>Abre una alerta y registra la primera intervención.</Empty>}</section>
  </div>;
}
function Rules({ rules, pending, onSave }: { rules: RiskRules; pending: boolean; onSave: (rules: RiskRules) => Promise<boolean> }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const fields = new FormData(event.currentTarget);
    await onSave({ min_grade: Number(fields.get('grade')), absence_percent: Number(fields.get('absence')), late_limit: Number(fields.get('late')) });
  }
  return <div className="teacher-flow"><Heading eyebrow="CRITERIOS TRANSPARENTES" title="Parámetros de riesgo" description="Define cuándo una señal merece atención. Los cambios se aplican a todos tus cursos."/>
    <div className="teacher-columns"><section className="card"><h2>Umbrales de alerta</h2><p className="teacher-subtitle">Valores iniciales de demostración; adáptalos al reglamento de tu curso.</p>
      <form className="functional-form teacher-rules-form" onSubmit={submit} key={JSON.stringify(rules)}>
        <label>Nota mínima (0–20)<input name="grade" type="number" min="0" max="20" step="0.01" required defaultValue={rules.min_grade}/><small>Se activa cuando la nota es menor al valor indicado.</small></label>
        <label>Faltas desde (%)<input name="absence" type="number" min="0.01" max="100" step="0.01" required defaultValue={rules.absence_percent}/><small>Faltas / clases dictadas × 100. Incluye el umbral.</small></label>
        <label>Tardanzas desde<input name="late" type="number" min="1" max="100" required defaultValue={rules.late_limit}/><small>Se activa al alcanzar esta cantidad de tardanzas.</small></label>
        <button className="button" disabled={pending}>Guardar y recalcular alertas</button>
      </form></section><section className="card teacher-explainer"><Activity size={27}/><h2>Cómo se interpreta el riesgo</h2><RiskBadge level="alto"/><p>Dos o más señales activas. Prioriza la conversación con el estudiante.</p><RiskBadge level="medio"/><p>Una señal activa. Revisa el contexto y acuerda una acción preventiva.</p><RiskBadge level="bajo"/><p>Ninguna señal activa con la información registrada. Una nota vacía no equivale a cero.</p>
      <div className="teacher-action-box"><strong>Ciclo de atención</strong><p>Una señal nueva o un cambio en los motivos reabre el caso. Si desaparecen las señales, se resuelve automáticamente. Los comentarios se conservan.</p></div>
      <p className="teacher-footnote">Referencia inicial: {defaultRules.min_grade}/20, {defaultRules.absence_percent} % de faltas y {defaultRules.late_limit} tardanzas. Estos criterios orientan al profesor y no sustituyen su evaluación.</p>
    </section></div>
  </div>;
}
