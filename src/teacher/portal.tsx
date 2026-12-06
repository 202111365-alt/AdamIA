import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, ArrowUpRight, Bell, BookOpen, CheckCircle2, ClipboardList, LayoutDashboard, LogOut, Menu, Moon, Plus, RefreshCw, Search, Settings, Settings2, ShieldCheck, Sparkles, Sun, Users } from 'lucide-react';
import { useAuth } from '../auth/session';
import { BrandMark, Modal, SectionHead } from '../components';
import { CampusPanel } from '../campus';
import { analyzeRisk, defaultRules, statusLabels, validateRecord, validateRules, type CaseStatus, type Risk, type RiskRules, type StudentRecord, type TeacherAlert, type TeacherData } from './domain';
import { findTeacherStudents, teacherRepository } from './repository';
import { demoTeacherId, demoTeacherRepository } from './demo';
import { demoTeacherEmail, demoTeacherRoot, signOutDemoTeacher } from './demo-access';
import { courseHref, courseKey, dataForCourse, dataForRecords, isSyntheticRoster, rosterEmail, studentHref, summarizeCourses } from './domain';
import { useTeacherTheme, type TeacherTheme } from './theme';
import { AccentInput, accentTokens } from '../appearance';
import TeacherAssistant, { type TeacherAssistantMessage } from './assistant';
import { CourseActivities, StudentAssessmentHistory } from './coursework';
import { saveScore } from './coursework-repository';
import { courseColor } from '../academic/course-colors';
import './teacher.css';

const riskLabels: Record<Risk, string> = { alto: 'Riesgo alto', medio: 'Riesgo medio', bajo: 'Sin indicadores' };
const dateTime = (value: string) => new Date(value).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('es-PE', { dateStyle: 'medium' });
const initials = (name: string) => name.split(' ').slice(0, 2).map(word => word[0]).join('');
function RiskBadge({ level }: { level: Risk }) { return <span className={`teacher-risk ${level}`}><span/>{riskLabels[level]}</span>; }
function StatusBadge({ status }: { status: CaseStatus }) { return <span className={`teacher-status ${status}`}>{statusLabels[status]}</span>; }
function Empty({ children }: { children: ReactNode }) { return <div className="teacher-empty"><CheckCircle2 size={27}/><p>{children}</p></div>; }

export default function TeacherPortal({ demo = false }: { demo?: boolean }) {
  const location = useLocation();
  const { user, loading, signOut } = useAuth();
  const { theme, setTheme, accent, setAccent } = useTeacherTheme(demo ? 'demo' : user?.id || 'guest');
  const [data, setData] = useState<TeacherData | null>(null);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(false);
  const [course, setCourse] = useState('');
  const [menu, setMenu] = useState(false);
  const [assistantMessages, setAssistantMessages] = useState<TeacherAssistantMessage[]>([]);
  const navigate = useNavigate();
  const root = demo ? demoTeacherRoot : '/docente';
  const showCourseFilter = location.pathname === root || location.pathname === root + '/' || location.pathname === root + '/alertas' || location.pathname === root + '/seguimiento';
  const teacherId = demo ? demoTeacherId : user?.id;
  const email = demo ? demoTeacherEmail : user?.email;
  const repository = demo ? demoTeacherRepository : teacherRepository;
  const refresh = useCallback(async () => {
    if (!teacherId) return;
    const result = await repository.load(teacherId);
    if (!mounted.current) return;
    setDenied(result === null);
    setData(result);
  }, [repository, teacherId]);

  useEffect(() => {
    mounted.current = true;
    const reload = () => {
      if (!busy.current) void refresh().catch(() => {
        if (mounted.current) setError(demo
          ? 'No se pudieron cargar los datos de prueba. Revisa el almacenamiento del navegador.'
          : 'No se pudo cargar el portal docente. Revisa la conexión y que la migración del módulo esté aplicada en Supabase.');
      });
    };
    reload();
    window.addEventListener('focus', reload);
    const timer = window.setInterval(reload, 30000);
    return () => { mounted.current = false; window.removeEventListener('focus', reload); clearInterval(timer); };
  }, [demo, refresh]);

  async function mutate(operation: () => Promise<void>) {
    if (busy.current || !data) return false;
    busy.current = true; setPending(true); setError(''); setNotice('');
    let saved = false;
    try {
      await operation();
      saved = true;
      await refresh();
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
    return mutate(() => repository.saveRecord(record));
  }
  async function saveRules(rules: RiskRules) {
    try { validateRules(rules); } catch (reason) { setError((reason as Error).message); return false; }
    if (!teacherId) return false;
    return mutate(() => repository.saveRules(teacherId, rules));
  }
  async function saveFollowup(alert: TeacherAlert, comment: string, action: string, due: string | null, status: CaseStatus) {
    if (!comment.trim() || !action.trim()) { setError('Completa el comentario y la acción de apoyo.'); return false; }
    return mutate(() => repository.saveFollowup(alert.id, comment, action, due, status));
  }

  if (!demo && loading) return <main className="auth-shell"><p role="status">Verificando acceso docente…</p></main>;
  if (!teacherId) return <Navigate to="/docente/acceso" replace/>;
  if (denied || !data) return <main className="auth-shell"><section className="card auth-card">
    <ShieldCheck size={30}/><h1>{denied ? 'Acceso docente pendiente' : error ? 'Portal no disponible' : 'Cargando portal docente…'}</h1>
    <p role={error ? 'alert' : 'status'}>{denied ? 'Tu cuenta está verificada, pero el administrador debe autorizar tu rol docente para acceder al padrón y a las alertas.' : error}</p>
    <Link to="/acceso" className="text-link">Volver al espacio de estudiante</Link>
    {demo ? <Link to="/docente/acceso" className="text-link" onClick={() => signOutDemoTeacher()}>Volver al acceso docente</Link>
      : <Link to="/cuenta?desde=docente" className="text-link">Gestionar cuenta</Link>}
    {error && <button className="button secondary" onClick={() => { setError(''); void refresh().catch(() => setError('No se pudo cargar el portal docente.')); }}>Reintentar</button>}
  </section></main>;

  const sharedRecords = data.records.filter(row => row.academic_class_id);
  const activeData = sharedRecords.length ? dataForRecords(data, sharedRecords) : data;
  const selectedData = course ? dataForRecords(activeData, activeData.records.filter(row => row.course === course)) : activeData;
  const active = selectedData.alerts.filter(row => row.status !== 'resuelto');
  const courses = [...new Set(activeData.records.map(row => row.course))].sort();
  const navItems = [
    { path: '', label: 'Inicio', icon: LayoutDashboard }, { path: '/cursos', label: 'Mis cursos', icon: BookOpen },
    { path: '/alertas', label: 'Alertas de riesgo', icon: Bell }, { path: '/seguimiento', label: 'Seguimiento', icon: ClipboardList },
    { path: '/asistente', label: 'Asistente IA', icon: Sparkles },
    { path: '/parametros', label: 'Parámetros', icon: Settings2 },
    { path: '/configuracion', label: 'Configuración', icon: Settings },
  ];
  async function logout() {
    setMenu(false);
    if (demo) {
      signOutDemoTeacher();
      navigate('/docente/acceso', { replace: true });
    } else if (await signOut()) navigate('/docente/acceso');
    else setError('No se pudo cerrar la sesión. Inténtalo de nuevo.');
  }
  const navLinks = navItems.map(({ path, label, icon: Icon }) => (
    <NavLink key={path} to={root + path} end={!path} onClick={() => setMenu(false)}>
      <Icon size={19} aria-hidden="true"/><span>{label}</span>
      {path === '/alertas' && active.length > 0 && <b className="teacher-count">{active.length}</b>}
    </NavLink>
  ));
  return <div className="teacher-app" data-theme={theme} data-custom-accent={accent ? 'true' : undefined} style={accentTokens(accent) as CSSProperties}>
    <a className="skip-link" href="#teacher-content">Saltar al contenido</a>
    <aside className="teacher-sidebar">
      <Link className="brand" to={root}><span className="brand-mark"><BrandMark/></span><span><strong>ADAM <span>IA</span></strong><small>Portal docente</small></span></Link>
      <nav aria-label="Navegación docente">{navLinks}</nav>
      <div className="sidebar-footer teacher-institution"><div className="institution-mark">URP</div><div><strong>Universidad Ricardo Palma</strong><small>{demo ? 'Cuenta de prueba' : 'Servicios académicos'}</small></div></div>
      <button className="teacher-logout" onClick={logout}><LogOut size={17}/> Cerrar sesión</button>
    </aside>
    <div className="teacher-workspace">
      <header className="teacher-topbar">
        <span className="teacher-topbar-title"><BookOpen size={17}/> {demo ? 'Portal docente · Prueba' : 'Portal docente'}</span>
        <div className="teacher-mobile-start">
          <button type="button" className="icon-button" aria-label="Abrir navegación" aria-haspopup="dialog" onClick={() => setMenu(true)}><Menu size={21}/></button>
          <Link className="mobile-brand" to={root} aria-label="ADAM IA, inicio docente"><BrandMark/> ADAM IA</Link>
        </div>
        <div>
        <div className="teacher-theme-switch" role="group" aria-label="Apariencia del portal docente">
          <button type="button" aria-label="Modo claro" aria-pressed={theme === 'light'} onClick={() => setTheme('light')} title="Modo claro"><Sun size={16}/><span>Claro</span></button>
          <button type="button" aria-label="Modo oscuro" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')} title="Modo oscuro"><Moon size={16}/><span>Oscuro</span></button>
        </div>
        <Link to={root + '/alertas'} className="teacher-notifications" aria-label={`Ver alertas: ${active.length} activas`}><Bell size={20}/>{active.length > 0 && <b>{active.length}</b>}</Link>
        <Link className="avatar" to={demo ? '/cuenta?desde=demo' : '/cuenta?desde=docente'} aria-label="Perfil y contraseña docente" title="Perfil y contraseña">{initials(demo ? 'Docente Prueba' : email || 'Docente')}</Link>
        <span className="teacher-profile"><strong>{email}</strong><small>{demo ? 'Cuenta de prueba' : 'Docente autorizado'}</small></span>
      </div></header>
      <main id="teacher-content" className="teacher-main">
        <div className="teacher-toolbar">{showCourseFilter ? <label>Curso<select aria-label="Filtrar por curso" value={course} onChange={event => setCourse(event.target.value)}><option value="">Todos mis cursos</option>{courses.map(name => <option key={name}>{name}</option>)}</select></label> : <span className="teacher-course-context"><BookOpen size={17}/> Acompañamiento por curso</span>}<button className="button secondary" disabled={pending} onClick={() => { setError(''); void refresh().then(() => setNotice('Información actualizada.')).catch(() => setError('No se pudo actualizar. Revisa tu conexión.')); }}><RefreshCw size={15}/> Actualizar</button></div>
        {error && <div className="notice teacher-message" role="alert">{error}<button onClick={() => setError('')} aria-label="Cerrar error">×</button></div>}
        {notice && <div className="teacher-success" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Cerrar aviso">×</button></div>}
        <Routes>
          <Route index element={<Overview data={selectedData} root={root}/>}/>
          <Route path="cursos" element={<TeacherCourses data={activeData} root={root} pending={pending} onSave={saveRecord}/>}/>
          <Route path="gestion" element={<Navigate to={root + '/cursos'} replace/>}/>
          <Route path="cursos/:courseKey" element={<CourseStudents data={activeData} root={root} pending={pending} onSave={saveRecord} refresh={refresh}/>}/>
          <Route path="cursos/:courseKey/actividades" element={<CourseStudents data={activeData} root={root} pending={pending} onSave={saveRecord} refresh={refresh} section="actividades"/>}/>
          <Route path="cursos/:courseKey/alertas" element={<CourseStudents data={activeData} root={root} pending={pending} onSave={saveRecord} refresh={refresh} section="alertas"/>}/>
          <Route path="cursos/:courseKey/seguimiento" element={<CourseStudents data={activeData} root={root} pending={pending} onSave={saveRecord} refresh={refresh} section="seguimiento"/>}/>
          <Route path="cursos/:courseKey/estudiantes/:id" element={<StudentDetail data={data} root={root} pending={pending} onSave={saveRecord}
            onSaveScore={(assessmentId, recordId, score) => mutate(async () => { await saveScore(assessmentId, recordId, score); })} onFollowup={saveFollowup}/>}/>
          <Route path="estudiantes" element={<Navigate to={root + '/cursos'} replace/>}/>
          <Route path="estudiantes/:id" element={<LegacyStudentLink data={data} root={root}/>}/>
          <Route path="alertas" element={<Alerts data={selectedData} root={root}/>}/>
          <Route path="seguimiento" element={<Followups data={selectedData} root={root}/>}/>
          <Route path="asistente" element={<TeacherAssistant data={activeData} root={root} demo={demo} messages={assistantMessages} setMessages={setAssistantMessages}/>}/>
          <Route path="parametros" element={<Rules rules={data.rules} pending={pending} onSave={saveRules}/>}/>
          <Route path="configuracion" element={<div className="teacher-flow">
            <Heading title="Configuración" description="Personaliza la apariencia de tu portal docente."><Link className="button secondary" to={demo ? '/cuenta?desde=demo' : '/cuenta?desde=docente'}>Cuenta y contraseña</Link></Heading>
            <div className="settings-form"><section className="card">
              <SectionHead icon={Settings2} title="Apariencia"/>
              <label>Tema<select aria-label="Tema" value={theme} onChange={event => setTheme(event.target.value as TeacherTheme)}><option value="light">Claro</option><option value="dark">Oscuro</option></select></label>
              <AccentInput key={accent ?? 'default'} accent={accent} setAccent={setAccent}/>
              <p className="muted">Los cambios se aplican al instante y se guardan en este navegador.</p>
            </section></div>
          </div>}/>
          <Route path="*" element={<Navigate to={root} replace/>}/>
        </Routes>
      </main>
    </div>
    {menu && <Modal title="Navegación docente" className="mobile-navigation" onClose={() => setMenu(false)}>
      <nav className="nav-group" aria-label="Navegación docente móvil">{navLinks}</nav>
      <button type="button" className="button secondary" onClick={logout}><LogOut size={17}/> Cerrar sesión</button>
    </Modal>}
  </div>;
}

function Heading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="teacher-heading"><div><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}
function Overview({ data, root }: { data: TeacherData; root: string }) {
  const active = data.alerts.filter(row => row.status !== 'resuelto');
  const courses = summarizeCourses(data);
  const metrics = [
    { label: 'Registros del padrón', value: data.records.length, icon: Users, path: '/cursos', color: 'cyan' },
    { label: 'Alertas pendientes', value: active.filter(row => row.status === 'pendiente').length, icon: Bell, path: '/alertas', color: 'amber' },
    { label: 'En seguimiento', value: active.filter(row => row.status === 'en_seguimiento').length, icon: Activity, path: '/seguimiento', color: 'violet' },
    { label: 'Casos resueltos', value: data.alerts.filter(row => row.status === 'resuelto').length, icon: CheckCircle2, path: '/seguimiento', color: 'lime' },
  ];
  const urgent = [...active].sort((a, b) => Number(b.level === 'alto') - Number(a.level === 'alto')).slice(0, 4);
  const levels: Risk[] = ['alto', 'medio', 'bajo'];
  return <div className="teacher-flow">
    <div className="page-heading dashboard-heading"><div><h1>Inicio docente</h1><p>Resumen de cursos y seguimiento de estudiantes.</p></div></div>
    <div className="dashboard-top">
      <CampusPanel title="Gestión de cursos" actions={[
        { to: root + '/cursos', label: 'Mis cursos', icon: BookOpen },
        { to: root + '/alertas', label: 'Revisar alertas', icon: Bell },
        { to: root + '/seguimiento', label: 'Seguimiento', icon: ClipboardList },
      ]}>Consulta el padrón, registra calificaciones y revisa los casos pendientes.</CampusPanel>
      <section className="card campus-agenda"><SectionHead icon={BookOpen} title="Mis cursos" action={<Link className="text-link" to={root + '/cursos'}>Ver todos <ArrowUpRight size={15}/></Link>}/>
        {courses.length ? <div className="campus-course-list">{courses.slice(0, 3).map(course =>
          <Link key={course.key} to={courseHref(root, course.name)}>
            <span className="section-icon"><BookOpen size={16}/></span><span><strong>{course.name}</strong>
              <small>{course.students} {course.students === 1 ? 'estudiante' : 'estudiantes'}</small></span><ArrowUpRight size={16} aria-hidden="true"/>
          </Link>)}</div> : <Empty>Aún no hay cursos en el padrón.</Empty>}
      </section>
    </div>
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
function RecordForm({ record, fixedCourse, fixedClassId, pending, onSave, onCancel }: { record?: StudentRecord; fixedCourse?: string; fixedClassId?: string | null; pending: boolean; onSave: SaveRecord; onCancel: () => void }) {
  const academicClassId = record?.academic_class_id ?? fixedClassId;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ok = await onSave({ id: record?.id || crypto.randomUUID(), name: String(form.get('name')).trim(), email: record?.email ?? String(form.get('email')).trim().toLowerCase(),
      course: fixedCourse || String(form.get('course')).trim(), academic_class_id: academicClassId,
      grade: academicClassId ? record?.grade ?? null : form.get('grade') === '' ? null : Number(form.get('grade')), sessions: Number(form.get('sessions')),
      absences: Number(form.get('absences')), late: Number(form.get('late')) });
    if (ok) onCancel();
  }
  return <section className="card teacher-editor"><h2>{record ? 'Actualizar datos académicos' : 'Registrar estudiante'}</h2><p className="teacher-subtitle">El correo institucional identifica al estudiante en el padrón del curso.</p>
    <form className="functional-form teacher-form" onSubmit={submit}>
      <label>Nombre completo<input name="name" required maxLength={120} defaultValue={record?.name}/></label>
      <label>Correo institucional<input name="email" type="email" required maxLength={254} placeholder="estudiante@urp.edu.pe" defaultValue={record && rosterEmail(record)} readOnly={Boolean(record)}/></label>
      <label className="teacher-form-wide">Curso y sección<input name="course" required maxLength={120} placeholder="Ej. Estadística · Grupo 03" defaultValue={fixedCourse || record?.course} readOnly={Boolean(fixedCourse)}/></label>
      {academicClassId ? <label>Promedio actual<input readOnly value={record?.grade ?? 'Sin evaluar'}/><small>Se calcula desde las evaluaciones del curso.</small></label>
        : <label>Nota actual (0–20)<input name="grade" type="number" min="0" max="20" step="0.01" placeholder="Sin evaluar" defaultValue={record?.grade ?? ''}/></label>}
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
    <Heading title="Mis cursos" description="Consulta el padrón, las notas y la asistencia por curso.">{!data.records.some(record => record.academic_class_id) && <button className="button" onClick={() => setAdding(true)}><Plus size={17}/> Registrar estudiante</button>}</Heading>
    {adding && <RecordForm pending={pending} onSave={onSave} onCancel={() => setAdding(false)}/>}
    <div className="teacher-courses-toolbar"><label className="teacher-search"><Search size={18}/><input aria-label="Buscar curso" value={search} placeholder="Buscar un curso o sección…" onChange={event => setSearch(event.target.value)}/></label><span>{courses.length} {courses.length === 1 ? 'curso' : 'cursos'}</span></div>
    <div className="teacher-courses-grid">{visible.map((course, index) => <Link className={`card teacher-course-card course-color-${index % 3}`} style={{ '--course-color': courseColor(course.name) } as CSSProperties} to={courseHref(root, course.name)} key={course.key}>
      <div className="teacher-course-card-top"><span className="teacher-course-symbol"><BookOpen size={26}/></span><span className="teacher-course-label">ESPACIO DEL CURSO</span></div>
      <h2>{course.name}</h2><p>Estudiantes y acompañamiento académico</p>
      <dl className="teacher-course-stats"><div><dt>Estudiantes</dt><dd>{course.students}</dd></div><div><dt>Alertas activas</dt><dd>{course.activeAlerts}</dd></div><div><dt>Promedio</dt><dd>{course.average === null ? '—' : course.average.toFixed(1)}<small>/20</small></dd></div></dl>
      <div className="teacher-course-card-footer"><span><Users size={15}/>{course.atRisk ? `${course.atRisk} con indicadores de riesgo` : 'Sin indicadores de riesgo'}</span><strong>Abrir curso</strong></div>
    </Link>)}</div>
    {!visible.length && <section className="card"><Empty>{courses.length ? 'No se encontraron cursos con ese nombre.' : 'Registra un estudiante e indica su curso para comenzar a organizar tu padrón.'}</Empty></section>}
  </div>;
}

function CourseStudents({ data, root, pending, onSave, refresh, section = 'estudiantes' }: {
  data: TeacherData; root: string; pending: boolean; onSave: SaveRecord; refresh: () => Promise<void>;
  section?: 'estudiantes' | 'actividades' | 'alertas' | 'seguimiento';
}) {
  const { courseKey: key = '' } = useParams();
  const courseData = dataForCourse(data, key);
  const name = courseData.records[0]?.course.trim();
  if (!name) return <Empty>Este curso no está disponible. <Link className="text-link" to={root + '/cursos'}>Volver a mis cursos</Link></Empty>;
  const href = courseHref(root, name);
  const classId = courseData.records.find(record => record.academic_class_id)?.academic_class_id;
  if (section === 'actividades' && !classId) return <Navigate to={href} replace/>;
  return <div className="teacher-flow">
    <nav className="teacher-course-breadcrumb" aria-label="Ubicación en mis cursos"><Link className="text-link" to={root + '/cursos'}>Mis cursos</Link><span>/</span><span>{name}</span></nav>
    <nav className="teacher-course-tabs" aria-label="Secciones del curso"><NavLink end to={href}><Users size={16}/>Estudiantes</NavLink>
      {classId && <NavLink to={href + '/actividades'}><ClipboardList size={16}/>Publicaciones y notas</NavLink>}
      <NavLink to={href + '/alertas'}><Bell size={16}/>Alertas del curso</NavLink><NavLink to={href + '/seguimiento'}><ClipboardList size={16}/>Seguimiento</NavLink></nav>
    {section === 'estudiantes' && <Students key={key} data={courseData} courseName={name} root={root} pending={pending} onSave={onSave}/>}
    {section === 'actividades' && classId && <>
      <Heading title={name} description="Publica tareas, exámenes y materiales. Registra las evaluaciones del curso."/>
      <CourseActivities key={classId} course={{ id: classId, name }} records={courseData.records} root={root} refresh={refresh}/>
    </>}
    {section === 'alertas' && <Alerts key={key} data={courseData} root={root}/>}
    {section === 'seguimiento' && <Followups data={courseData} root={root}/>}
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
  const [results, setResults] = useState<{ query: string; ids: Set<string> | null } | null>(null);
  const query = search.trim().toLowerCase();
  const teacherId = data.records[0]?.teacher_id;
  const demo = root === demoTeacherRoot;
  useEffect(() => {
    if (!query || !teacherId || demo) return;
    const controller = new AbortController();
    const courses = [...new Set(data.records.map(row => row.course))];
    const timer = window.setTimeout(() => {
      void findTeacherStudents(teacherId, courses, query, controller.signal)
        .then(ids => { if (!controller.signal.aborted) setResults({ query, ids }); })
        .catch(() => { if (!controller.signal.aborted) setResults({ query, ids: null }); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, teacherId, demo, data.records]);
  const matches = results?.query === query ? results.ids : null;
  const rows = data.records.filter(row => (!query || (matches
    ? matches.has(row.id) : row.name.toLowerCase().includes(query) || rosterEmail(row).toLowerCase().includes(query)))
    && (!level || analyzeRisk(row, data.rules).level === level));
  return <div className="teacher-flow"><Heading title={courseName} description="Padrón, calificaciones y asistencia del curso."><button className="button" onClick={() => setAdding(true)}><Plus size={17}/> Registrar estudiante</button></Heading>
    {adding && <RecordForm fixedCourse={courseName} fixedClassId={data.records.find(row => row.academic_class_id)?.academic_class_id}
      pending={pending} onSave={onSave} onCancel={() => setAdding(false)}/>}
    <section className="card"><div className="teacher-table-toolbar"><label className="teacher-search"><Search size={18}/><input aria-label="Buscar estudiante" placeholder="Buscar por nombre o correo…" value={search} onChange={event => setSearch(event.target.value)}/></label><select aria-label="Filtrar por riesgo" value={level} onChange={event => setLevel(event.target.value)}><option value="">Todos los niveles</option><option value="alto">Riesgo alto</option><option value="medio">Riesgo medio</option><option value="bajo">Sin indicadores</option></select><span>{rows.length} registros</span></div>
      <div className="teacher-table-wrap"><table className="teacher-table"><thead><tr><th>Estudiante</th><th>Nota</th><th>Faltas</th><th>Tardanzas</th><th>Riesgo</th><th><span className="sr-only">Detalle</span></th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><Link className="teacher-person" to={studentHref(root, row)}><span className="teacher-initials">{initials(row.name)}</span><span><strong>{row.name}</strong><small>{isSyntheticRoster(row.email) ? 'Registro sintético' : rosterEmail(row)}</small></span></Link></td><td><strong>{row.grade ?? '—'}</strong><small className="teacher-cell-note">/ 20</small></td><td>{row.absences} / {row.sessions}<small className="teacher-cell-note">{row.sessions ? Math.round(row.absences / row.sessions * 100) : 0} %</small></td><td>{row.late}</td><td><RiskBadge level={analyzeRisk(row, data.rules).level}/></td><td><Link className="text-link" to={studentHref(root, row)}>Ver ficha</Link></td></tr>)}</tbody></table></div>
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
  return <div className="teacher-flow"><Heading title="Alertas de riesgo" description="Revisa las alertas generadas a partir de las notas y la asistencia."/>
    <div className="teacher-tabs" role="group" aria-label="Estado de alertas">{[['activas', 'Activas'], ['pendiente', 'Pendientes'], ['en_seguimiento', 'En seguimiento'], ['resuelto', 'Resueltas'], ['todas', 'Todas']].map(([value, label]) => <button key={value} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>)}</div>
    <section className="card"><div className="section-head"><h2>Bandeja de atención</h2><span className="muted">{rows.length} casos</span></div>{rows.map(row => <AlertRow key={row.id} alert={row} data={data} root={root}/>)}{!rows.length && <Empty>No hay alertas para este filtro.</Empty>}</section>
    <p className="teacher-footnote">Las alertas llegan a este panel y se actualizan cada 30 segundos o al pulsar Actualizar. Son señales de apoyo, no diagnósticos ni sanciones.</p>
  </div>;
}

type SaveFollowup = (alert: TeacherAlert, comment: string, action: string, due: string | null, status: CaseStatus) => Promise<boolean>;
type SaveAssessmentScore = (assessmentId: string, recordId: string, score: number) => Promise<boolean>;
function StudentDetail({ data, root, pending, onSave, onSaveScore, onFollowup }: {
  data: TeacherData; root: string; pending: boolean; onSave: SaveRecord; onSaveScore: SaveAssessmentScore; onFollowup: SaveFollowup;
}) {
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
    <Heading title={record.name} description={`${rosterEmail(record)} · ${record.course}`}><button className="button secondary" onClick={() => setEditing(!editing)}>Actualizar datos</button></Heading>
    {editing && <RecordForm key={record.id} record={record} pending={pending} onSave={onSave} onCancel={() => setEditing(false)}/>}
    <div className="teacher-detail-metrics">{[['Nota actual', record.grade === null ? 'Sin evaluar' : `${record.grade} / 20`], ['Faltas', `${record.absences} de ${record.sessions} clases`], ['Tardanzas', record.late], ['Asistencia puntual', `${Math.max(0, record.sessions - record.absences - record.late)} clases`]].map(([label, value]) => <div className="card" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    {record.academic_class_id && <StudentAssessmentHistory key={record.id} classId={record.academic_class_id} recordId={record.id}
      pending={pending} onSaveScore={onSaveScore}/>}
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
  return <div className="teacher-flow"><Heading title="Seguimiento docente" description="Comentarios, acciones y próximas revisiones de cada caso."/>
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
  return <div className="teacher-flow"><Heading title="Parámetros de riesgo" description="Configura los umbrales de notas y asistencia para tus cursos."/>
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
