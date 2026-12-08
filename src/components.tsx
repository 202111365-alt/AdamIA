import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from 'motion/react';
import {
  ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Bell, BookOpen, CalendarDays,
  ChartNoAxesCombined, ClipboardCheck, GraduationCap, Home, Library, Menu, Moon, Search,
  Pin, PinOff, Settings, Sparkles, Sun, X, type LucideIcon,
} from 'lucide-react';
import { useData, useOptionalData, statusOf } from './store';
import { formatDate } from './dates';
import { useAppearance } from './appearance';
import { useAcademicAlerts } from './academic/alerts';
import { normalizeProfileName } from './academic/profile-name';
import { performancePercent } from './academic/calculations';
import { useAuth } from './auth/session';
import type { Course } from './types';
import { BrandMark } from './brand';

export { BrandMark } from './brand';

const enterEase = [0.2, 0.7, 0.3, 1] as const;

const navigation = [
  { label: 'Académico', items: [
    ['/dashboard', 'Inicio', Home],
    ['/cursos', 'Mis cursos', BookOpen],
    ['/notas', 'Calificaciones', GraduationCap],
    ['/tareas', 'Tareas', ClipboardCheck],
    ['/calendario', 'Calendario', CalendarDays],
  ] },
  { label: 'Servicios', items: [
    ['/recursos', 'Recursos', Library],
    ['/asistente', 'Asistente IA', Sparkles],
    ['/progreso', 'Mi progreso', ChartNoAxesCombined],
    ['/configuracion', 'Configuración', Settings],
  ] },
] as const;

export function Layout() {
  return <MotionConfig reducedMotion="user"><LazyMotion features={domAnimation} strict><Workspace/></LazyMotion></MotionConfig>;
}

function Workspace() {
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [pointerInRail, setPointerInRail] = useState(false);
  const [keyboardInRail, setKeyboardInRail] = useState(false);
  const { pinned, setPinned } = useAppearance();
  const { data, updateProfile, error, clearError, refresh, pending } = useData();
  const alerts = useAcademicAlerts(data);
  const location = useLocation();
  const initials = data.profile.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'A';
  const current = navigation.flatMap(group => [...group.items]).find(([path]) => location.pathname.startsWith(path));
  const isDark = data.profile.theme === 'dark';
  const reducedMotion = useReducedMotion();
  const peeking = !pinned && (pointerInRail || keyboardInRail);
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(location.pathname);
  const section = current?.[1] || 'Inicio';
  const animateRoute = !reducedMotion && lastPath.current !== location.pathname;

  useEffect(() => {
    const onKeyboard = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearch(value => !value);
      }
    };
    document.addEventListener('keydown', onKeyboard);
    return () => document.removeEventListener('keydown', onKeyboard);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${section} · ADAM IA`;
    if (lastPath.current !== location.pathname) main.current?.focus({ preventScroll: true });
    lastPath.current = location.pathname;
  }, [location.pathname, section]);

  const navGroups = navigation.map(group => <div className="nav-group" key={group.label}>
    <p>{group.label}</p>
    {group.items.map(([to, label, Icon]) => <NavLink to={to} key={to} onClick={() => setMenu(false)}>
      <Icon size={18} aria-hidden="true"/><span>{label}</span>
    </NavLink>)}
  </div>);

  return <div className="app" data-rail-pinned={pinned}>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <div className="rail-slot">
      <aside className="sidebar" data-expanded={pinned || peeking} data-peeking={peeking}
        onPointerEnter={event => { if (event.pointerType === 'mouse') setPointerInRail(true); }}
        onPointerLeave={() => setPointerInRail(false)}
        onFocusCapture={event => { if (event.target.matches(':focus-visible')) setKeyboardInRail(true); }}
        onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardInRail(false); }}
        onKeyDown={event => {
          if (event.key === 'Escape' && !pinned) {
            setPointerInRail(false);
            setKeyboardInRail(false);
          }
        }}>
        <Link className="brand" to="/dashboard"><span className="brand-mark"><BrandMark/></span>
          <span className="rail-caption"><strong>ADAM<span> IA</span></strong><small>Portal del estudiante</small></span>
        </Link>
        <nav aria-label="Principal">{navGroups}</nav>
        <div className="rail-bottom">
          <button type="button" className="rail-pin" aria-pressed={pinned} title={pinned ? 'Desfijar barra lateral' : 'Fijar barra lateral'}
            aria-label="Fijar barra lateral"
          disabled={pending} onClick={() => {
              setPointerInRail(false);
              setKeyboardInRail(false);
              setPinned(!pinned);
            }}>
            {pinned ? <PinOff size={18} aria-hidden="true"/> : <Pin size={18} aria-hidden="true"/>}
            <span className="rail-caption">Fijar barra lateral</span>
          </button>
          <div className="sidebar-footer">
            <div className="institution-mark">URP</div>
            <div className="rail-caption"><strong>Universidad Ricardo Palma</strong>{data.profile.semester && <small>Período {data.profile.semester}</small>}</div>
          </div>
        </div>
      </aside>
    </div>
    <div className="workspace">
      <header className="topbar">
        <div className="topbar-start">
          <button className="icon-button mobile-menu" aria-label="Abrir navegación" onClick={() => setMenu(true)}><Menu size={21}/></button>
          <span className="breadcrumb"><span>Portal del estudiante</span><span className="breadcrumb-divider">/</span><strong>{section}</strong></span>
          <Link className="mobile-brand" to="/dashboard" aria-label="ADAM IA, inicio"><BrandMark/> ADAM IA</Link>
        </div>
        <div className="topbar-actions">
          <div className="topbar-search">
            <button className="search-trigger" onClick={() => setSearch(true)} aria-label="Buscar en ADAM IA"><Search size={17}/><span>Buscar en ADAM IA</span></button>
            <kbd className="search-shortcut" aria-hidden="true">Ctrl K</kbd>
          </div>
          <button className="icon-button theme-button" disabled={pending} aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'} onClick={() => updateProfile({ theme: isDark ? 'light' : 'dark' })}>{isDark ? <Sun size={18}/> : <Moon size={18}/>}</button>
          <button className="icon-button notification-button" aria-label="Ver avisos académicos" aria-haspopup="dialog" onClick={() => setNotifications(true)}><Bell size={18}/>{data.profile.notifications && Boolean(alerts.deliveries.length || alerts.reminders.length || alerts.upcoming.length || alerts.announcements.length) && <i/>}</button>
          <SessionMenu initials={initials}/>
        </div>
      </header>
      <main id="contenido" className="page" ref={main} tabIndex={-1}>
        {error && <div className="notice data-notice" role="alert">{error}<div className="actions"><button className="button secondary" onClick={() => { clearError(); void refresh(); }}>Reintentar</button><button className="icon-button" aria-label="Cerrar aviso" onClick={clearError}><X size={16}/></button></div></div>}
        <m.div key={location.pathname} initial={animateRoute ? { opacity: .78, y: 6 } : false}
          animate={{ opacity: 1, y: 0 }} transition={{ duration: animateRoute ? .19 : 0, ease: enterEase }}>
          <Outlet/>
        </m.div>
      </main>
    </div>
    {menu && <Modal title="Navegación" className="mobile-navigation" onClose={() => setMenu(false)}><nav aria-label="Principal móvil">{navGroups}</nav></Modal>}
    {search && <CommandMenu onClose={() => setSearch(false)}/>}
    {notifications && <Notifications alerts={alerts} onClose={() => setNotifications(false)}/>}
    {!data.profile.name && <WelcomeProfile/>}
  </div>;
}

export function Title({ title, sub, action }: { title: string; sub: string; action?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{sub}</p></div>{action}</div>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function Modal({ title, children, onClose, className = '' }: { title: string; children: ReactNode; onClose?: () => void; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement>(null);
  const store = useOptionalData();
  const titleId = useId();
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const activeElement = document.activeElement;
    if (!opener.current && activeElement instanceof HTMLElement && activeElement !== document.body) {
      opener.current = activeElement;
    }
    dialog.showModal();
    dialog.querySelector<HTMLElement>('input:not([type="checkbox"]), textarea')?.focus();
    return () => {
      dialog.close();
      queueMicrotask(() => {
        if (!dialog.open && document.activeElement === document.body && opener.current?.isConnected) {
          opener.current.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return <dialog ref={ref} className={`modal ${className}`} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose?.(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose?.(); }}>
    <m.div className="modal-content" initial={reducedMotion ? false : { opacity: .65, y: 5 }}
      animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : .16, ease: enterEase }}>
      <div className="modal-head"><h2 id={titleId}>{title}</h2>{onClose && <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={20}/></button>}</div>
      {store?.error && <p className="notice" role="alert">{store.error}</p>}
      {children}
    </m.div>
  </dialog>;
}

function SessionMenu({ initials }: { initials: string }) {
  const { signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const avatar = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    cancel.current?.focus({ preventScroll: true });
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open]);

  function closeMenu() {
    setOpen(false);
    avatar.current?.focus({ preventScroll: true });
  }

  async function confirmSignOut() {
    setSigningOut(true);
    setFailed(false);
    if (await signOut().catch(() => false)) return;
    setFailed(true);
    setSigningOut(false);
  }

  return <div className="session-menu" ref={menu}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (open && event.key === 'Escape') {
        event.stopPropagation();
        closeMenu();
      }
    }}>
    <button type="button" ref={avatar} className="avatar" aria-label="Opciones de sesión" title="Opciones de sesión"
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => {
        setFailed(false);
        setOpen(!open);
      }}>{initials}</button>
    {open && <m.div className="session-panel" id={panelId} role="dialog" aria-labelledby={titleId}
      initial={reducedMotion ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : .14, ease: enterEase }}>
      <h2 id={titleId}>¿Deseas cerrar sesión?</h2>
      {failed && <div className="notice" role="alert">No se pudo cerrar la sesión. Inténtalo de nuevo.</div>}
      <div className="actions">
        <button type="button" ref={cancel} className="button secondary" disabled={signingOut} onClick={closeMenu}>Cancelar</button>
        <button type="button" className="button danger-button" disabled={signingOut} onClick={confirmSignOut}>
          {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
        </button>
      </div>
      {!signingOut && <Link className="text-link session-profile" to="/configuracion" onClick={() => setOpen(false)}>Mi perfil</Link>}
    </m.div>}
  </div>;
}

function WelcomeProfile() {
  const { data, updateProfile, pending } = useData();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const name = normalizeProfileName(value);
  return <Modal title="¿Cómo quieres que te llamemos?" className="welcome-profile">
    <p>Elige el nombre o apodo que verás en AdamIA. Puedes cambiarlo después en Mi perfil.</p>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (!name || pending) return;
      if (await updateProfile({ name, theme: data.profile.theme })) navigate('/dashboard', { replace: true });
    }}>
      <label htmlFor="welcome-name">Nombre o apodo</label>
      <input id="welcome-name" value={value} autoComplete="nickname" required maxLength={120}
        onChange={event => setValue(event.target.value)}/>
      <button type="submit" className="button" disabled={!name || pending}>
        {pending ? 'Guardando…' : 'Aceptar'}<ArrowRight size={16} aria-hidden="true"/>
      </button>
    </form>
  </Modal>;
}

export function SectionHead({ icon: Icon, title, detail, action }: { icon?: LucideIcon; title: string; detail?: string; action?: ReactNode }) {
  return <div className="section-head"><div className="section-title">
    {Icon && <span className="section-icon"><Icon size={17} aria-hidden="true"/></span>}
    <div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>
  </div>{action}</div>;
}

export function ProgressBar({ value, label = 'Avance', color }: { value: number; label?: string; color?: string }) {
  const percentage = Math.max(0, Math.min(100, value));
  return <div className="progress-track" role="progressbar" aria-label={label} aria-valuenow={percentage} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percentage}%`, backgroundColor: color }}/></div>;
}

const courseNumber = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export function CoursePerformance({ course }: { course: Pick<Course, 'name' | 'grade' | 'hasGrades' | 'color'> }) {
  if (course.grade === null) return <p className="course-performance-empty">{course.hasGrades ? 'Sin calificaciones ponderadas' : 'Sin calificaciones'}</p>;
  const performance = performancePercent(course.grade);
  return <div className="course-performance">
    <div><span>Promedio ponderado</span><strong>{courseNumber.format(course.grade)}/20</strong></div>
    <div><span>Rendimiento</span><strong>{courseNumber.format(performance)} %</strong></div>
    <ProgressBar value={performance} label={`Rendimiento de ${course.name}`} color={course.color}/>
  </div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function CountStrip({ children }: { children: ReactNode }) {
  return <div className="count-strip">{children}</div>;
}

export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="text-link" to={to}>{children}<ArrowUpRight size={15} aria-hidden="true"/></Link>;
}

function CommandMenu({ onClose }: { onClose: () => void }) {
  const { data } = useData();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const itemId = useId();
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const term = normalize(query.trim());
  const results = term ? [
    ...data.courses.map(course => ({ name: course.name, type: 'Curso', to: `/cursos/${course.id}`, Icon: BookOpen })),
    ...data.tasks.map(task => ({ name: task.title, type: 'Tarea', to: `/tareas?tarea=${task.id}`, Icon: ClipboardCheck })),
    ...data.resources.map(resource => ({ name: resource.title, type: 'Recurso', to: `/recursos?recurso=${resource.id}`, Icon: Library })),
    ...navigation.flatMap(group => group.items.map(([to, name, Icon]) => ({ name, type: 'Sección', to, Icon }))),
  ].filter(item => normalize(item.name).includes(term)).slice(0, 9) :
    navigation[0].items.map(([to, name, Icon]) => ({ name, type: 'Sección', to, Icon }));

  const open = (to: string) => { onClose(); navigate(to); };
  useEffect(() => {
    document.getElementById(`${itemId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, itemId, query]);
  return <Modal title="Buscar en ADAM IA" className="command-menu" onClose={onClose}>
    <label className="command-input"><Search size={19}/><input autoFocus value={query} placeholder="Cursos, tareas, recursos…"
      aria-label="Buscar cursos, tareas y recursos" role="combobox" aria-expanded={results.length > 0} aria-controls={`${itemId}-results`}
      aria-activedescendant={results.length ? `${itemId}-${active}` : undefined}
      onChange={event => { setQuery(event.target.value); setActive(0); }}
      onKeyDown={event => {
        if (!results.length) return;
        if (event.key === 'ArrowDown') { event.preventDefault(); setActive((active + 1) % results.length); }
        if (event.key === 'ArrowUp') { event.preventDefault(); setActive((active + results.length - 1) % results.length); }
        if (event.key === 'Enter') { event.preventDefault(); open(results[active].to); }
      }}/></label>
    <div className="command-results" role="listbox" id={`${itemId}-results`} aria-label="Resultados de búsqueda">
      {results.map(({ name, type, to, Icon }, index) => <button key={to + name + index} type="button" role="option" tabIndex={-1} id={`${itemId}-${index}`}
        aria-selected={active === index} onMouseEnter={() => setActive(index)} onClick={() => open(to)}>
        <Icon size={17}/><span>{name}<small>{type}</small></span><ArrowRight size={16}/>
      </button>)}
    </div>
    {!results.length && <Empty>No se encontraron coincidencias.</Empty>}
    <div className="command-footer"><span><ArrowUp size={13}/><ArrowDown size={13}/> Navegar</span><span><kbd>Enter</kbd> Abrir</span><span><kbd>Esc</kbd> Cerrar</span></div>
  </Modal>;
}

function Notifications({ alerts, onClose }: { alerts: ReturnType<typeof useAcademicAlerts>; onClose: () => void }) {
  const { data, dismissReminder, pending } = useData();
  return <Modal title="Avisos académicos" className="notice-dialog" onClose={onClose}>
    {data.profile.notifications ? <>
      {alerts.reminders.map(({ task, reminder }) => <div key={reminder.id} className="row notification-row">
        <span className="notice-row-icon" aria-hidden="true"><Bell size={17}/></span>
        <Link to={`/tareas?tarea=${task.id}`} onClick={onClose}><strong>{task.title}</strong><small>Recordatorio programado</small></Link>
        <button className="icon-button" disabled={pending} onClick={() => void dismissReminder(reminder.id)} aria-label={`Descartar recordatorio: ${task.title}`}><X size={16}/></button>
      </div>)}
      {alerts.deliveries.map(task => <Link key={task.id} className="row notification-row" to={`/tareas?tarea=${task.id}`} onClick={onClose}>
        <span className="notice-row-icon" aria-hidden="true"><CalendarDays size={17}/></span><span><strong>{task.title}</strong><small>{statusOf(task) === 'Vencida' ? 'Vencida' : 'Próxima entrega'} · {formatDate(task.due)}</small></span><ArrowRight size={17}/>
      </Link>)}
      {alerts.upcoming.map(event => <Link key={event.id} className="row notification-row"
        to={event.type === 'Tarea' ? `/tareas?asignada=${event.id}` : `/calendario?fecha=${event.date}`} onClick={onClose}>
        <span className="notice-row-icon" aria-hidden="true"><CalendarDays size={17}/></span><span><strong>{event.title}</strong><small>{event.type} del docente · {formatDate(event.date)}</small></span><ArrowRight size={17}/>
      </Link>)}
      {alerts.announcements.map(post => {
        const course = data.courses.find(item => item.academicClassId === post.academic_class_id);
        return course && <Link key={post.id} className="row notification-row" to={`/cursos/${course.id}`} onClick={onClose}>
          <span className="notice-row-icon" aria-hidden="true"><Bell size={17}/></span><span><strong>{post.title}</strong><small>Anuncio docente · {course.name}</small></span><ArrowRight size={17}/>
        </Link>;
      })}
      {!alerts.deliveries.length && !alerts.reminders.length && !alerts.upcoming.length && !alerts.announcements.length && <Empty>No tienes avisos pendientes.</Empty>}
    </> : <Empty>Los avisos están desactivados en tu perfil.</Empty>}
    <Link className="button secondary" to="/configuracion" onClick={onClose}>Preferencias</Link>
  </Modal>;
}

export function ConfirmRemoval({ title, children, onClose, onRemove, pending }: { title: string; children: ReactNode; onClose: () => void; onRemove: () => Promise<void>; pending: boolean }) {
  return <Modal title={title} onClose={onClose}>{children}<div className="actions modal-actions">
    <button className="button secondary" onClick={onClose}>Cancelar</button>
    <button className="button danger-button" disabled={pending} onClick={() => void onRemove()}>{title}</button>
  </div></Modal>;
}
