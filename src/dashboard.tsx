import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardCheck, Clock3, Map, Sparkles } from 'lucide-react';
import { Card, Empty, SectionHead, TextLink } from './components';
import { asDate, dateKey, formatDate, formatLongDate } from './dates';
import { statusOf, useData } from './store';
import { CourseMap } from './course-map';
import { CampusPanel } from './campus';
import { finiteAverage } from './academic/calculations';

const dayLabel = new Intl.DateTimeFormat('es-PE', { weekday: 'short' });

export function Dashboard() {
  const { data } = useData();
  const [mapOpen, setMapOpen] = useState(false);
  const now = new Date();
  const today = dateKey(now);
  const profileName = data.profile.name;
  const pending = data.tasks.filter(task => statusOf(task) !== 'Completada').sort((a, b) => a.due.localeCompare(b.due));
  const upcoming = pending.filter(task => task.due >= today);
  const deliveries = (upcoming.length ? upcoming : pending).slice(0, 3);
  const agenda = data.events.filter(event => event.date >= today && event.type !== 'Tarea')
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)).slice(0, 2);
  const average = finiteAverage(data.courses.map(course => course.grade))?.toFixed(1) ?? '—';
  const metrics = [
    { Icon: BookOpen, label: 'Cursos activos', value: data.courses.length, link: '/cursos', tone: 'violet' },
    { Icon: ClipboardCheck, label: 'Tareas pendientes', value: pending.length, link: '/tareas', tone: 'lime' },
    { Icon: ChartNoAxesCombined, label: 'Promedio general', value: average, unit: '/ 20', link: '/progreso', tone: 'cyan' },
    { Icon: Clock3, label: 'Horas de estudio', value: data.studyHours, unit: 'h', link: '/progreso', tone: 'amber' },
  ];

  return <div className="dashboard">
    <div className="page-heading dashboard-heading">
      <div><h1>{profileName ? `Hola, ${profileName}.` : 'Portal del estudiante'}</h1>
        <p>{data.profile.semester ? `Período académico: ${data.profile.semester}` : 'Resumen académico'}</p></div>
      <div className="date-meta"><CalendarDays size={16}/><time dateTime={today}>{formatLongDate(now)}</time></div>
    </div>
    <div className="dashboard-top">
      <CampusPanel title="Mi espacio académico" actions={[
        { to: '/cursos', label: 'Mis cursos', icon: BookOpen },
        { to: '/notas', label: 'Calificaciones', icon: ChartNoAxesCombined },
        { to: '/asistente', label: 'Asistente IA', icon: Sparkles },
      ]}>Consulta tus materias, notas y herramientas de estudio.</CampusPanel>
      <Card className="campus-agenda">
        <SectionHead icon={CalendarDays} title="Agenda académica" action={<TextLink to="/calendario">Ver calendario</TextLink>}/>
        {agenda.length ? agenda.map(event => <Link key={event.id} className="delivery-item" to="/calendario">
          <span className="delivery-dot" aria-hidden="true"/>
          <span className="delivery-title"><strong>{event.title}</strong><small>{event.type} · {event.time}</small></span>
          <time dateTime={event.date}>{formatDate(event.date)}</time>
        </Link>) : <Empty>No tienes próximos eventos en el calendario.</Empty>}
      </Card>
    </div>
    <div className="dashboard-metrics" aria-label="Resumen académico">
      {metrics.map(({ Icon, label, value, unit, link, tone }) => <Link className="metric" key={label} to={link}>
        <span className={`metric-icon ${tone}`}><Icon size={18}/></span><ArrowUpRight size={15} className="metric-arrow"/>
        <strong>{value}{unit && <small>{unit}</small>}</strong><span>{label}</span>
      </Link>)}
    </div>
    <div className="dashboard-work">
      <Card className="recent-courses">
        <SectionHead icon={BookOpen} title="Mis cursos" action={<TextLink to="/cursos">Ver todos</TextLink>}/>
        {data.courses.length ? <>
          <div className="campus-course-list">{data.courses.slice(0, 4).map(course => <Link key={course.id} to={`/cursos/${course.id}`}>
            <span className="section-icon"><BookOpen size={16}/></span><span><strong>{course.name}</strong><small>{course.teacher || `${course.progress}% de avance`}</small></span>
            <ArrowUpRight size={16} aria-hidden="true"/>
          </Link>)}</div>
          <button type="button" className="text-link campus-map-link" aria-haspopup="dialog" onClick={() => setMapOpen(true)}><Map size={16}/> Mapa de cursos</button>
        </> : <Empty>Aún no tienes cursos asignados.</Empty>}
      </Card>
      <Card className="deliveries-card">
        <SectionHead icon={CalendarDays} title={upcoming.length || !pending.length ? 'Próximas entregas' : 'Entregas pendientes'} action={<TextLink to="/tareas">Ver todas</TextLink>}/>
        {deliveries.length ? <div className="delivery-list">{deliveries.map(task => {
          const course = data.courses.find(item => item.id === task.courseId);
          return <Link key={task.id} className="delivery-item" to={`/tareas?tarea=${task.id}`}>
            <span className="delivery-dot" style={{ backgroundColor: course?.color }} aria-hidden="true"/>
            <span className="delivery-title"><strong>{task.title}</strong><small>{course?.name}</small></span>
            <time dateTime={task.due}>{formatDate(task.due)}</time>
          </Link>;
        })}</div> : <Empty>No tienes entregas pendientes.</Empty>}
      </Card>
    </div>
    <Card className="activity-card"><SectionHead icon={Activity} title="Actividad semanal" detail="Minutos de estudio de los últimos siete días" action={<TextLink to="/progreso">Ver progreso</TextLink>}/><WeeklyChart values={data.weekly}/></Card>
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
