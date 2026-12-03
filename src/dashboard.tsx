import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardCheck, Clock3, Orbit, Sparkles, Target } from 'lucide-react';
import { Card, Empty, ProgressBar, SectionHead, TextLink } from './components';
import { asDate, dateKey, formatDate, formatLongDate } from './dates';
import { statusOf, useData } from './store';
import { CourseMap } from './course-map';
import { DepthSurface } from './depth-surface';
import { finiteAverage } from './academic/calculations';

const dayLabel = new Intl.DateTimeFormat('es-PE', { weekday: 'short' });

export function OrbitArtwork({ className = '' }: { className?: string }) {
  const id = useId();
  const orbitAngle = -22;
  const point = (angle: number) => {
    const t = angle * Math.PI / 180;
    return { x: 280 + 180 * Math.cos(t), y: 149 + 48 * Math.sin(t) };
  };
  return <svg className={`orbit-art ${className}`} viewBox="0 0 500 300" fill="none" aria-hidden="true">
    <defs>
      <pattern id={`${id}-dots`} width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="#e5f7af" opacity=".24"/></pattern>
      <radialGradient id={`${id}-fade`} cx=".58" cy=".48" r=".55"><stop stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/></radialGradient>
      <mask id={`${id}-mask`}><rect width="500" height="300" fill={`url(#${id}-fade)`}/></mask>
      <radialGradient id={`${id}-sphere`} cx=".68" cy=".25" r=".77"><stop stopColor="#3a4a29"/><stop offset=".58" stopColor="#1e2719"/><stop offset="1" stopColor="#151a14"/></radialGradient>
    </defs>
    <rect width="500" height="300" fill={`url(#${id}-dots)`} mask={`url(#${id}-mask)`}/>
    <g opacity=".21" stroke="#b0c198" strokeWidth=".65">
      <path d="M111 149h338M280 17v266" strokeDasharray="3 6"/>
      <circle cx="280" cy="149" r="104" strokeDasharray="2 6"/>
      <circle cx="280" cy="149" r="123"/>
      <path d="M100 238h46v28M411 61h32V37M398 234h40m-20-7v14M123 82h28m-14-7v14"/>
    </g>
    <g transform={`rotate(${orbitAngle} 280 149)`} strokeWidth="1">
      <ellipse cx="280" cy="149" rx="188" ry="56" stroke="#a7b694" opacity=".24"/>
      <ellipse cx="280" cy="149" rx="180" ry="48" stroke="var(--art-accent, #d6f48f)" opacity=".55"/>
      <ellipse cx="280" cy="149" rx="172" ry="41" stroke="#b9ce8c" opacity=".2" strokeDasharray="2 4"/>
    </g>
    <circle cx="280" cy="149" r="83" fill={`url(#${id}-sphere)`} stroke="var(--art-accent, #cee995)" strokeOpacity=".72" strokeWidth="1"/>
    <g transform="rotate(21 280 149)" stroke="var(--art-accent, #d4f58c)">
      {[22, 44, 64, 77].map((radius, index) => <ellipse key={radius} cx="280" cy="149" rx={radius} ry="83" opacity={.50 - index * .075} strokeWidth=".75"/>)}
      <path d="M280 66v166" opacity=".55" strokeWidth=".75"/>
      {[-66, -46, -23, 0, 23, 46, 66].map(offset => {
        const radius = Math.sqrt(83 ** 2 - offset ** 2);
        return <ellipse key={offset} cx="280" cy={149 + offset} rx={radius} ry={radius * .235} strokeWidth=".75" opacity={offset === 0 ? .54 : .33}/>;
      })}
    </g>
    <g transform={`rotate(${orbitAngle} 280 149)`}>
      <path d="M100 149a180 48 0 0 0 360 0" stroke="var(--art-accent, #dbfb93)" strokeWidth="1.3" opacity=".86"/>
      {[14, 130, 233].map((angle, index) => {
        const { x, y } = point(angle);
        return <g key={angle} fill="var(--art-accent, #e4fca0)"><circle cx={x} cy={y} r={index === 1 ? 10 : 7} opacity=".14"/><circle cx={x} cy={y} r={index === 1 ? 4 : 2.7}/></g>;
      })}
    </g>
    <g fill="#d9f2a0"><circle cx="410" cy="91" r="1.7"/><circle cx="155" cy="192" r="1.3"/><circle cx="349" cy="260" r="1.25"/><circle cx="220" cy="33" r="1.6"/></g>
    <g stroke="#d9f2a0" strokeWidth=".9" opacity=".7"><path d="M415 215v12m-6-6h12M184 65v10m-5-5h10M363 48v10m-5-5h10"/></g>
  </svg>;
}

export function Dashboard() {
  const { data } = useData();
  const [mapOpen, setMapOpen] = useState(false);
  const now = new Date();
  const today = dateKey(now);
  const firstName = data.profile.name.trim().split(/\s+/)[0];
  const pending = data.tasks.filter(task => statusOf(task) !== 'Completada').sort((a, b) => a.due.localeCompare(b.due));
  const upcoming = pending.filter(task => task.due >= today);
  const next = upcoming[0] || pending[0];
  const deliveries = (upcoming.length ? upcoming : pending).slice(0, 3);
  const nextCourse = data.courses.find(course => course.id === next?.courseId);
  const average = finiteAverage(data.courses.map(course => course.grade))?.toFixed(1) ?? '—';
  const metrics = [
    { Icon: BookOpen, label: 'Cursos activos', value: data.courses.length, link: '/cursos', tone: 'violet' },
    { Icon: ClipboardCheck, label: 'Tareas pendientes', value: pending.length, link: '/tareas', tone: 'lime' },
    { Icon: ChartNoAxesCombined, label: 'Promedio general', value: average, unit: '/ 20', link: '/progreso', tone: 'cyan' },
    { Icon: Clock3, label: 'Horas de estudio', value: data.studyHours, unit: 'h', link: '/progreso', tone: 'amber' },
  ];

  return <div className="dashboard">
    <div className="page-heading dashboard-heading">
      <div><h1>{firstName ? `Hola, ${firstName}.` : 'Hola.'}</h1><p>Organiza tus entregas y sigue tu progreso académico.</p></div>
      <div className="date-meta"><CalendarDays size={16}/><time dateTime={today}>{formatLongDate(now)}</time></div>
    </div>
    <div className="dashboard-top">
      <DepthSurface className="hero-feature" tilted>
        <OrbitArtwork/>
        <div className="hero-copy">
          <span className="hero-symbol" aria-hidden="true"><Sparkles size={21}/></span>
          <h2>Entra en<br/>modo estudio.</h2>
          <p>Prepara tu próxima entrega o repasa un tema con tu asistente académico.</p>
          <div className="hero-actions">
            <Link className="button hero-button" to="/asistente">Abrir asistente <ArrowRight size={17}/></Link>
            {data.courses.length > 0 && <button type="button" className="hero-map-action" aria-haspopup="dialog" onClick={() => setMapOpen(true)}>
              <Orbit size={17} aria-hidden="true"/> Mapa de cursos
            </button>}
          </div>
        </div>
      </DepthSurface>
      <DepthSurface className="card focus-card">
        <SectionHead icon={Target} title={next && next.due < today ? 'Entrega vencida' : 'Próxima entrega'}/>
        {next ? <>
          <div className="focus-content">
            <p className="focus-date"><CalendarDays size={15}/> <time dateTime={next.due}>{formatLongDate(asDate(next.due))}</time></p>
            <h3>{next.title}</h3>
            <p>{nextCourse?.name}</p>
          </div>
          <div className="focus-footer"><span className={`pill ${next.priority.toLowerCase()}`}>Prioridad {next.priority.toLowerCase()}</span><Link className="icon-button focus-link" to={`/tareas?q=${encodeURIComponent(next.title)}`} aria-label={`Ver tarea: ${next.title}`}><ArrowUpRight size={19}/></Link></div>
        </> : <Empty>Estás al día con tus entregas.</Empty>}
      </DepthSurface>
    </div>
    <div className="dashboard-metrics" aria-label="Resumen académico">
      {metrics.map(({ Icon, label, value, unit, link, tone }) => <Link className="metric" key={label} to={link}>
        <span className={`metric-icon ${tone}`}><Icon size={18}/></span><ArrowUpRight size={15} className="metric-arrow"/>
        <strong>{value}{unit && <small>{unit}</small>}</strong><span>{label}</span>
      </Link>)}
    </div>
    <div className="dashboard-work">
      <Card className="activity-card"><SectionHead icon={Activity} title="Actividad semanal" detail="Minutos de estudio de los últimos siete días" action={<TextLink to="/progreso">Progreso</TextLink>}/><WeeklyChart values={data.weekly}/></Card>
      <Card className="deliveries-card">
        <SectionHead icon={CalendarDays} title={upcoming.length || !pending.length ? 'Próximas entregas' : 'Entregas pendientes'} action={<TextLink to="/tareas">Ver todas</TextLink>}/>
        {deliveries.length ? <div className="delivery-list">{deliveries.map(task => {
          const course = data.courses.find(item => item.id === task.courseId);
          return <Link key={task.id} className="delivery-item" to={`/tareas?q=${encodeURIComponent(task.title)}`}>
            <span className="delivery-dot" style={{ backgroundColor: course?.color }} aria-hidden="true"/>
            <span className="delivery-title"><strong>{task.title}</strong><small>{course?.name}</small></span>
            <time dateTime={task.due}>{formatDate(task.due)}</time>
          </Link>;
        })}</div> : <Empty>No tienes entregas pendientes.</Empty>}
      </Card>
    </div>
    <Card className="recent-courses">
      <SectionHead icon={BookOpen} title="Mis cursos" action={<TextLink to="/cursos">Ver cursos</TextLink>}/>
      {data.courses.length ? <div className="recent-grid">{data.courses.slice(0, 3).map(course => <Link key={course.id} to={`/cursos/${course.id}`}>
        <div className="recent-title"><strong>{course.name}</strong><ArrowUpRight size={17}/></div>
        <ProgressBar value={course.progress} label={course.name}/><small>{course.progress}% completado</small>
      </Link>)}</div> : <Empty>Aún no tienes cursos.</Empty>}
    </Card>
    {mapOpen && <CourseMap courses={data.courses} onClose={() => setMapOpen(false)}/>}
  </div>;
}

function WeeklyChart({ values }: { values: number[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  if (!values.length) return <Empty>Aún no hay actividad registrada.</Empty>;
  const high = Math.max(...values, 0);
  const step = Math.max(20, Math.ceil(high / 80) * 20);
  const max = step * 4;
  const days = values.map((_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index - values.length + 1);
    return dayLabel.format(date);
  });
  return <div className="weekly-chart">
    <div className="weekly-scale" aria-hidden="true">{[max, step * 3, step * 2, step, 0].map(tick => <span key={tick}>{tick}</span>)}</div>
    <div className="weekly-plot">
      <div className="weekly-grid" aria-hidden="true">{[0, 1, 2, 3, 4].map(line => <i key={line}/>)}</div>
      <div className="weekly-columns" style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}>
        {values.map((value, index) => <button key={index} className={`chart-column ${value === high ? 'peak' : ''}`}
          aria-label={`${days[index]}: ${value} minutos`} aria-pressed={selected === index}
          onClick={() => setSelected(selected === index ? null : index)}>
          <span className="bar" style={{ height: `${Math.max(0, value) / max * 100}%` }}/>
          <span className="bar-value">{value}</span><span className="bar-day">{days[index]}</span>
        </button>)}
      </div>
    </div>
  </div>;
}
