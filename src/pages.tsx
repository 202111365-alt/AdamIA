import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Bell, BookOpen, ChartNoAxesCombined, Check,
  CircleCheck, ClipboardCheck, Download, ExternalLink, FileSpreadsheet, FileText, Grid2X2, Library, List, Megaphone,
  Link2, Pencil, Plus, Presentation, Search, Settings2, Shield, Sparkles, Star, Trash2, Video,
} from 'lucide-react';

import { Card, ConfirmRemoval, CountStrip, CoursePerformance, Empty, Modal, ProgressBar, SectionHead, Title } from './components';
import { addDays, dateKey, formatDate } from './dates';
import { AccentSetting } from './appearance';
import { courseProgressLabels } from './academic/calculations';
import { ReminderEditor } from './academic/reminders';
import { normalizeProfileName } from './academic/profile-name';
import { academicRepository } from './academic/repository';
import { resourceFileError, resourceFileFormats, resourceTypes, resourceUrl } from './academic/resources';
import { postLabels, type ClassPost } from './academic/shared-coursework';
import { InstallApp } from './pwa';
import { StudyMemoryEditor } from './academic/study-memory';
import { useAuth } from './auth/session';
import { statusOf, useData } from './store';
import type { AppData, Priority, Resource, Status, Task } from './types';

const taskStates: Status[] = ['Pendiente', 'En progreso', 'Completada'];
const priorities: Priority[] = ['Alta', 'Media', 'Baja'];
const resourceIcons = { PDF: FileText, Word: FileText, PowerPoint: Presentation, Excel: FileSpreadsheet, Video, Enlace: Link2 };
const publicationDate = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'America/Lima' });

function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="filter-search"><Search size={17}/><input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)}/></label>;
}

function FilterButtons({ items, selected, onChange, label }: { items: string[]; selected: string; onChange: (value: string) => void; label: string }) {
  return <div className="segments" role="group" aria-label={label}>{items.map(item => <button key={item} type="button" aria-pressed={item === selected} onClick={() => onChange(item)}>{item}</button>)}</div>;
}

function matches(text: string, query: string) {
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  return normalize(text).includes(normalize(query.trim()));
}

export function Courses() {
  const { data } = useData();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('Todos');
  const [grid, setGrid] = useState(true);
  const courses = data.courses.filter(course => matches(course.name, query) && (
    filter === 'Todos' || (filter === 'Favoritos' && course.favorite) ||
    (filter === 'En curso' && course.progress < 100) || (filter === 'Completados' && course.progress === 100)
  ));
  return <div className="flow">
    <Title title="Mis cursos" sub="Revisa tus materias, materiales y avances."/>
    <div className="toolbar">
      <SearchField label="Buscar cursos" value={query} onChange={setQuery}/>
      <FilterButtons label="Filtrar cursos" items={['Todos', 'En curso', 'Completados', 'Favoritos']} selected={filter} onChange={setFilter}/>
      <button className="icon-button secondary" aria-label={grid ? 'Cambiar a vista de lista' : 'Cambiar a vista de cuadrícula'} onClick={() => setGrid(!grid)}>{grid ? <List size={19}/> : <Grid2X2 size={18}/>}</button>
    </div>
    {courses.length ? <div className={grid ? 'collection course-grid' : 'collection course-grid list-view'}>{courses.map(course => <Link className="card course-tile" key={course.id} to={`/cursos/${course.id}`}>
      <div className="tile-top"><span className="course-symbol" style={{ color: course.color }}><BookOpen size={22}/></span>{course.favorite && <Star className="favorite" size={17} aria-label="Favorito"/>}</div>
      <div className="tile-copy"><h2>{course.name}</h2><p>{course.teacher}</p></div>
      <div className="tile-progress">
        <CoursePerformance course={course}/>
        <div className="course-metrics">
          {course.progressMetric === 'evaluatedWeight' && <span>Peso evaluado {course.progress} %</span>}
          <span>{course.taskCount ? `Tareas personales ${course.completedTasks}/${course.taskCount}` : 'Sin tareas personales'}</span>
        </div>
      </div>
      <span className="tile-link">Ver curso <ArrowUpRight size={17}/></span>
    </Link>)}</div> : <Card><Empty>{data.courses.length ? 'No hay cursos que coincidan con tu búsqueda.' : 'Aún no tienes cursos asignados.'}</Empty></Card>}
  </div>;
}

export function CourseDetail() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { data, toggleCourseFavorite, pending } = useData();
  const course = data.courses.find(item => item.id === id);
  if (!course) return <div className="flow"><Title title="Curso no encontrado" sub="El curso solicitado no está disponible."/><Link className="text-link" to="/cursos"><ArrowLeft size={16}/> Volver a cursos</Link></div>;
  const tasks = data.tasks.filter(task => task.courseId === course.id);
  const resources = data.resources.filter(resource => resource.courseId === course.id);
  const classId = course.academicClassId;
  const posts = classId ? (data.classPosts ?? []).filter(post => post.academic_class_id === classId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id)) : [];
  const assigned = posts.filter(post => post.kind === 'task');
  const units = course.units.map((unit, index) => <div className="row unit-row" key={`${index}-${unit}`}><span className="unit-number">{index + 1}</span><strong>{unit}</strong></div>);
  const attendance = data.attendance?.find(row => row.course_id === course.id);
  const recommendations = (data.recommendations ?? []).filter(row => row.course_id === course.id);

  return <div className="flow">
    <div className="section-head">{location.state?.fromProgress === true
      ? <button type="button" className="text-link back-link" onClick={() => navigate(-1)}><ArrowLeft size={16}/> Volver a Mi progreso</button>
      : <Link to="/cursos" className="text-link back-link"><ArrowLeft size={16}/> Mis cursos</Link>}
      <button className="button secondary" disabled={pending} aria-pressed={course.favorite} onClick={() => void toggleCourseFavorite(course.id, !course.favorite)}><Star size={16}/> Favorito</button></div>
    <section className="course-banner">
      <div><span className="course-symbol" style={{ color: course.color }}><BookOpen size={23}/></span><h1>{course.name}</h1><p>{course.description}</p><small>{[course.teacher, data.profile.semester].filter(Boolean).join(' · ')}</small></div>
      <div className="course-score"><strong>{course.progress}%</strong><span>{courseProgressLabels[course.progressMetric]}</span><ProgressBar value={course.progress} color={course.color}/></div>
    </section>
    <div className="split course-overview">
      {classId ? <CoursePublications posts={posts}/> : <Card><SectionHead icon={BookOpen} title="Temas y unidades"/>{units.length ? units : <Empty>Aún no hay unidades.</Empty>}</Card>}
      <Card><SectionHead icon={ChartNoAxesCombined} title="Resumen académico"/><div className="course-summary"><strong>{course.grade?.toFixed(2) ?? '—'}<small> / 20</small></strong><span>Calificación actual</span></div>
        {assigned.length > 0 && <p>{assigned.length} {assigned.length === 1 ? 'tarea asignada' : 'tareas asignadas'}</p>}
        {tasks.length > 0 && <p>{tasks.filter(task => task.status === 'Completada').length} de {tasks.length} tareas personales completadas</p>}
        {attendance && attendance.sessions > 0 && <p>Asistencia: {Math.round((attendance.sessions - attendance.absences) * 100 / attendance.sessions)} % · {attendance.absences} faltas · {attendance.late} tardanzas</p>}
        <div className="actions"><Link className="button secondary" to={`/notas?curso=${course.id}`}>Ver calificaciones</Link>
          <Link className="button secondary" to={`/asistente?curso=${course.id}`}><Sparkles size={16}/> Preguntar sobre este curso</Link></div></Card>
    </div>
    <div className="split">
      <Card><SectionHead icon={ClipboardCheck} title="Tareas personales"/>
        {tasks.map(task => <Link className="row related-row" key={task.id} to={`/tareas?tarea=${task.id}`}><strong>{task.title}</strong><span className="pill neutral">{statusOf(task)}</span></Link>)}
        {!tasks.length && <Empty>Aún no hay tareas personales.</Empty>}
      </Card>
      <Card><SectionHead icon={Library} title="Mis materiales"/>
        {resources.map(resource => <Link className="row related-row" key={resource.id} to={`/recursos?recurso=${resource.id}`}><strong>{resource.title}</strong><span className="pill neutral">{resource.type}</span></Link>)}
        {!resources.length && <Empty>Aún no guardaste materiales para este curso.</Empty>}
      </Card>
    </div>
    {classId && units.length > 0 && <Card><SectionHead icon={BookOpen} title="Temas y unidades"/>{units}</Card>}
    {recommendations.length > 0 && <Card className="course-posts"><SectionHead title="Recomendaciones para ti"/>
      {recommendations.map(item => <article className="row" key={item.id}><p>{item.advice}</p></article>)}
    </Card>}
  </div>;
}

function CoursePublications({ posts }: { posts: ClassPost[] }) {
  return <Card className="course-posts">
    <SectionHead icon={Megaphone} title="Publicaciones del docente"/>
    {posts.length ? <ul className="course-publications" role="list">{posts.map(post => {
      const materialUrl = post.kind === 'material' ? resourceUrl(post.url ?? undefined) : undefined;
      return <li className="row course-publication" key={post.id}>
        <div className="publication-meta"><span className="pill neutral">{postLabels[post.kind]}</span>
          <time dateTime={post.created_at}>{publicationDate.format(new Date(post.created_at))}</time>
        </div>
        <h3>{post.title}</h3>
        {post.due_on && <small>{post.kind === 'task' ? 'Entrega' : 'Fecha del examen'} · <time dateTime={post.due_on}>{formatDate(post.due_on)}</time>
          {post.starts_at && ` · ${post.starts_at.slice(0, 5)}`}</small>}
        {post.description && <p>{post.description}</p>}
        {post.kind === 'task' && <Link className="text-link" to={`/tareas?asignada=${post.id}`} aria-label={`Ver tarea: ${post.title}`}>Ver tarea <ArrowRight size={14}/></Link>}
        {post.kind === 'exam' && post.due_on && <Link className="text-link" to={`/calendario?fecha=${post.due_on}`} aria-label={`Ver en calendario: ${post.title}`}>Ver en calendario <ArrowRight size={14}/></Link>}
        {materialUrl && <a className="text-link" href={materialUrl} target="_blank" rel="noreferrer" aria-label={`Abrir material: ${post.title}`}>Abrir material <ExternalLink size={14}/></a>}
      </li>;
    })}</ul> : <Empty>El docente aún no ha publicado en este curso.</Empty>}
  </Card>;
}

export function Tasks() {
  const { data, saveTask, deleteTask, pending } = useData();
  const [modal, setModal] = useState<Task | null | undefined>();
  const [remove, setRemove] = useState<Task | null>(null);
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState('Todas');
  const [assignmentFilter, setAssignmentFilter] = useState('Todas');
  const query = params.get('q') || '';
  const selectedId = params.get('tarea');
  const assignmentId = params.get('asignada');
  const today = dateKey();
  const upcoming = dateKey(addDays(new Date(), 7));
  const assigned = (data.classPosts ?? []).filter(post => post.kind === 'task' && post.due_on
    && (assignmentId ? post.id === assignmentId : matches(post.title, query)
      && (assignmentFilter === 'Todas' || post.due_on >= today && (assignmentFilter !== 'Próximas' || post.due_on <= upcoming))))
    .sort((a, b) => a.due_on!.localeCompare(b.due_on!));
  const statuses = [...taskStates, 'Vencida'];
  const tasks = data.tasks.filter(task => selectedId ? task.id === selectedId : matches(task.title, query) && (filter === 'Todas' || statusOf(task) === filter));
  const taskStatusClass = (task: Task) => ({ Pendiente: 'neutral', 'En progreso': 'medium', Completada: 'low', Vencida: 'high' }[statusOf(task)]);
  const changeFilter = (status: string) => { if (selectedId) setParams({}); setFilter(status); };

  return <div className="flow">
    <Title title="Mis tareas" sub="Consulta tus entregas y organiza tus actividades personales."
      action={<button className="button" onClick={() => setModal(null)}><Plus size={18}/> Nueva tarea</button>}/>
    {(assignmentId || data.courses.some(course => course.academicClassId)) && <Card className="course-posts">
      <SectionHead title="Tareas asignadas por docentes"/>
      {assignmentId ? <Link to="/tareas" className="text-link">Ver todas las tareas</Link> : <div className="toolbar">
        <FilterButtons label="Tareas asignadas" items={['Todas', 'Pendientes', 'Próximas']} selected={assignmentFilter} onChange={setAssignmentFilter}/>
      </div>}
      {assigned.length ? assigned.map(post => <article className="row" key={post.id}>
        <div><strong>{post.title}</strong><small>{data.courses.find(course => course.academicClassId === post.academic_class_id)?.name} · {formatDate(post.due_on!)}</small>
          {post.description && <p>{post.description}</p>}</div>
      </article>) : <Empty>No hay tareas asignadas en esta vista.</Empty>}
    </Card>}
    <CountStrip>{statuses.map(status => <button className="count-item" key={status} aria-pressed={!selectedId && status === filter} onClick={() => changeFilter(status === filter ? 'Todas' : status)}>
      <strong>{data.tasks.filter(task => statusOf(task) === status).length}</strong><span>{status}</span>
    </button>)}</CountStrip>
    <div className="toolbar">
      <SearchField label="Buscar tareas" value={query} onChange={value => setParams(value ? { q: value } : {}, { replace: true })}/>
      <label className="inline-select"><span id="task-filter-label">Estado</span><select aria-labelledby="task-filter-label" value={selectedId ? 'Todas' : filter} onChange={event => changeFilter(event.target.value)}>
        {['Todas', ...statuses].map(status => <option key={status}>{status}</option>)}
      </select></label>
      {selectedId && <Link className="button secondary" to="/tareas">Ver todas las tareas</Link>}
    </div>
    <Card className="task-card">
      <SectionHead title="Actividades personales"/>
      {tasks.length ? <table className="task-table">
        <thead><tr><th scope="col">Tarea</th><th scope="col">Entrega</th><th scope="col">Prioridad</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
        <tbody>{tasks.map(task => <tr key={task.id}>
          <td className="task-name"><strong>{task.title}</strong><small>{data.courses.find(course => course.id === task.courseId)?.name}</small></td>
          <td className="task-date"><time dateTime={task.due}>{formatDate(task.due)}</time></td>
          <td className="task-priority"><span className={`pill ${task.priority.toLowerCase()}`}>{task.priority}</span></td>
          <td className="task-status"><button className={`pill status-control ${taskStatusClass(task)}`} aria-label={`${task.status === 'Completada' ? 'Reabrir' : 'Completar'}: ${task.title}`}
            disabled={pending} onClick={() => void saveTask({ ...task, status: task.status === 'Completada' ? 'Pendiente' : 'Completada', progress: task.status === 'Completada' ? 0 : 100 })}>
            {task.status === 'Completada' && <Check size={14}/>} {statusOf(task)}</button></td>
          <td className="task-actions"><div className="actions"><button className="icon-button" aria-label={`Editar: ${task.title}`} onClick={() => setModal(task)}><Pencil size={16}/></button>
            <button className="icon-button danger" aria-label={`Eliminar: ${task.title}`} onClick={() => setRemove(task)}><Trash2 size={16}/></button></div></td>
        </tr>)}</tbody>
      </table> : <Empty>No hay tareas que coincidan con estos filtros.</Empty>}
    </Card>
    {modal !== undefined && <TaskModal task={modal} onClose={() => setModal(undefined)}/>}
    {remove && <Modal title="Eliminar tarea" onClose={() => setRemove(null)}><p>¿Eliminar «{remove.title}» y su evento del calendario?</p><div className="actions modal-actions">
      <button className="button secondary" onClick={() => setRemove(null)}>Cancelar</button>
      <button className="button danger-button" disabled={pending} onClick={async () => { if (await deleteTask(remove.id)) setRemove(null); }}>Eliminar tarea</button>
    </div></Modal>}
  </div>;
}

function TaskModal({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { data, saveTask, pending } = useData();
  const [draft, setDraft] = useState<Task>(() => task || { id: crypto.randomUUID(), title: '', courseId: data.courses[0]?.id || '', due: dateKey(), priority: 'Media', status: 'Pendiente', progress: 0 });
  const [reminder, setReminder] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.title.trim()) return;
    if (await saveTask({ ...draft, title: draft.title.trim() })) onClose();
  };
  if (reminder && task) return <ReminderEditor task={task} onClose={() => setReminder(false)}/>;
  return <Modal title={task ? 'Editar tarea' : 'Nueva tarea'} onClose={onClose}>
    <form onSubmit={submit}>
      <label>Título<input autoFocus required maxLength={200} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })}/></label>
      <label>Curso<select value={draft.courseId} onChange={event => setDraft({ ...draft, courseId: event.target.value })}>
        <option value="">Sin curso</option>{data.courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
      </select></label>
      <div className="form-grid">
        <label>Entrega<input required type="date" value={draft.due} onChange={event => setDraft({ ...draft, due: event.target.value })}/></label>
        <label>Prioridad<select value={draft.priority} onChange={event => setDraft({ ...draft, priority: event.target.value as Priority })}>{priorities.map(priority => <option key={priority}>{priority}</option>)}</select></label>
        <label>Estado<select value={draft.status} onChange={event => {
          const status = event.target.value as Status;
          setDraft({ ...draft, status, progress: status === 'Completada' ? 100 : status === 'Pendiente' ? 0 : Math.max(1, Math.min(99, draft.progress)) });
        }}>{taskStates.map(state => <option key={state}>{state}</option>)}</select></label>
        <label>Avance · {draft.progress}%<input type="range" min="0" max="100" value={draft.progress} onChange={event => {
          const progress = Number(event.target.value);
          setDraft({ ...draft, progress, status: progress === 100 ? 'Completada' : progress === 0 ? 'Pendiente' : 'En progreso' });
        }}/></label>
      </div>
      <div className="actions modal-actions">{task && <button type="button" className="button secondary" onClick={() => setReminder(true)}><Bell size={16}/> Recordatorio</button>}
        <button type="button" className="button secondary" onClick={onClose}>Cancelar</button><button type="submit" className="button" disabled={pending || !draft.title.trim()}>Guardar tarea</button></div>
    </form>
  </Modal>;
}

export function Resources() {
  const { data, saveResource, deleteResource, pending } = useData();
  const [params, setParams] = useSearchParams();
  const [type, setType] = useState('Todos');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<Resource | null | undefined>();
  const [removing, setRemoving] = useState<Resource | null>(null);
  const query = params.get('q') || '';
  const selectedId = params.get('recurso');
  const filtered = data.resources.filter(resource => selectedId ? resource.id === selectedId : matches(resource.title, query) && (type === 'Todos' || resource.type === type));
  const pages = Math.max(1, Math.ceil(filtered.length / 6));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * 6, current * 6);

  return <div className="flow">
    <Title title="Recursos de estudio" sub="Guarda tus archivos y enlaces por curso."
      action={<button className="button" onClick={() => setModal(null)}><Plus size={18}/> Agregar recurso</button>}/>
    <div className="toolbar resource-toolbar">
      <SearchField label="Buscar recursos" value={query} onChange={value => { setParams(value ? { q: value } : {}, { replace: true }); setPage(1); }}/>
      <FilterButtons label="Tipo de recurso" items={['Todos', ...resourceTypes]} selected={selectedId ? '' : type} onChange={value => { if (selectedId) setParams({}); setType(value); setPage(1); }}/>
      {selectedId && <Link className="button secondary" to="/recursos">Ver todos los recursos</Link>}
    </div>
    {shown.length ? <div className="collection">{shown.map(resource => {
      const Icon = resourceIcons[resource.type];
      const url = resourceUrl(resource.url);
      return <Card key={resource.id} className="resource-tile">
        <div className="tile-top"><span className="resource-symbol"><Icon size={21}/></span><span className="pill neutral">{resource.type}</span>{resource.favorite && <Star className="favorite" size={17} aria-label="Favorito"/>}</div>
        <div className="tile-copy"><h2>{resource.title}</h2><p>{data.courses.find(course => course.id === resource.courseId)?.name}</p>
          {resource.attachment && <p className="resource-filename">{resource.attachment.name}</p>}</div>
        <div className="resource-footer">{resource.attachment ? <ResourceDownload attachment={resource.attachment}/> : url && <a className="text-link" href={url} target="_blank" rel="noreferrer">Abrir recurso <ExternalLink size={15}/></a>}
          <div className="actions"><button className="button secondary" onClick={() => setModal(resource)} aria-label={`Editar recurso: ${resource.title}`}>Editar</button>
            <button className="icon-button danger" aria-label={`Eliminar recurso: ${resource.title}`} onClick={() => setRemoving(resource)}><Trash2 size={16}/></button></div></div>
      </Card>;
    })}</div> : <Card><Empty>No se encontraron recursos.</Empty></Card>}
    {pages > 1 && <div className="pagination"><button className="button secondary" disabled={current === 1} onClick={() => setPage(current - 1)}>Anterior</button><span>Página {current} de {pages}</span><button className="button secondary" disabled={current === pages} onClick={() => setPage(current + 1)}>Siguiente</button></div>}
    {modal !== undefined && <ResourceModal resource={modal} onClose={() => setModal(undefined)} onSave={saveResource}/>}
    {removing && <ConfirmRemoval title="Eliminar recurso" onClose={() => setRemoving(null)} pending={pending}
      onRemove={async () => { if (await deleteResource(removing.id)) setRemoving(null); }}><p>¿Eliminar «{removing.title}»?</p></ConfirmRemoval>}
  </div>;
}

function ResourceDownload({ attachment }: { attachment: NonNullable<Resource['attachment']> }) {
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download() {
    setDownloading(true);
    setFailed(false);
    try {
      const link = document.createElement('a');
      link.href = await academicRepository.resourceDownloadUrl(attachment);
      link.download = attachment.name;
      link.click();
    } catch {
      setFailed(true);
    } finally {
      setDownloading(false);
    }
  }
  return <div className="resource-download"><button type="button" className="text-link" disabled={downloading} onClick={download}>
    {downloading ? 'Preparando…' : 'Descargar archivo'} <Download size={15}/></button>
    {failed && <p role="alert">No se pudo descargar. Inténtalo de nuevo.</p>}
  </div>;
}

function ResourceModal({ resource, onClose, onSave }: {
  resource: Resource | null;
  onClose: () => void;
  onSave: (resource: Resource, file?: File, previous?: Resource) => Promise<boolean>;
}) {
  const { data, pending } = useData();
  const [draft, setDraft] = useState<Resource>(() => resource || ({ id: crypto.randomUUID(), title: '', courseId: data.courses[0]?.id || '', type: 'Enlace', favorite: false }));
  const [source, setSource] = useState<'archivo' | 'enlace'>(resource?.attachment ? 'archivo' : 'enlace');
  const [file, setFile] = useState<File>();
  const formats = draft.type === 'Enlace' ? [] : Object.keys(resourceFileFormats[draft.type]).map(extension => `.${extension}`);
  const usesFile = formats.length > 0 && source === 'archivo';
  const attachment = usesFile && resource?.type === draft.type ? resource.attachment : undefined;
  const fileError = usesFile && file ? resourceFileError(draft.type, file) : '';
  const url = usesFile ? undefined : resourceUrl(draft.url);
  const canSave = draft.title.trim() && (usesFile ? !fileError && (file || attachment) : url && url.length <= 2048);

  return <Modal title={resource ? 'Editar recurso' : 'Agregar recurso'} onClose={pending ? undefined : onClose}>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (pending || !canSave) return;
      if (await onSave({ ...draft, title: draft.title.trim(), url, attachment }, usesFile ? file : undefined, resource || undefined)) onClose();
    }}>
      <label>Título<input autoFocus required maxLength={200} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })}/></label>
      <div className="form-grid">
        <label>Curso<select value={draft.courseId} onChange={event => setDraft({ ...draft, courseId: event.target.value })}>
          <option value="">Sin curso</option>{data.courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
        </select></label>
        <label>Tipo<select value={draft.type} onChange={event => {
          const type = event.target.value as Resource['type'];
          setDraft({ ...draft, type });
          setFile(undefined);
          setSource(type === 'Enlace' || (type === resource?.type && resource.url) ? 'enlace' : 'archivo');
        }}>{resourceTypes.map(type => <option key={type}>{type}</option>)}</select></label>
      </div>
      {formats.length > 0 && <label>Guardar como<select value={source} onChange={event => {
        setSource(event.target.value === 'archivo' ? 'archivo' : 'enlace');
        setFile(undefined);
      }}><option value="archivo">Archivo</option><option value="enlace">Enlace</option></select></label>}
      {usesFile ? <>
        <label>{attachment ? 'Reemplazar archivo' : 'Archivo'}<input key={draft.type} type="file" accept={formats.join(',')}
          required={!attachment} aria-invalid={fileError ? true : undefined} aria-describedby="resource-file-help"
          onChange={event => setFile(event.target.files?.[0])}/></label>
        <p id="resource-file-help" className="resource-file-help">{formats.join(', ')} · Máx. 50 MB</p>
        {attachment && <p className="resource-filename">Archivo guardado: {attachment.name}</p>}
        {fileError && <p className="notice" role="alert">{fileError}</p>}
      </> : <label>URL del recurso<input type="url" maxLength={2048} required placeholder="https://…" value={draft.url || ''} onChange={event => setDraft({ ...draft, url: event.target.value })}/></label>}
      <label className="check"><input type="checkbox" checked={draft.favorite} onChange={event => setDraft({ ...draft, favorite: event.target.checked })}/> Marcar como favorito</label>
      <div className="actions modal-actions"><button type="button" className="button secondary" onClick={onClose} disabled={pending}>Cancelar</button><button type="submit" className="button" disabled={pending || !canSave}>{pending ? 'Guardando…' : 'Guardar recurso'}</button></div>
    </form>
  </Modal>;
}

export function Settings() {
  const { data, updateProfile, pending } = useData();
  const { user } = useAuth();
  const { hash } = useLocation();
  const [changes, setChanges] = useState<Partial<AppData['profile']>>({});
  const [saved, setSaved] = useState(false);
  const draft = { ...data.profile, ...changes };
  const privacy = useRef<HTMLDivElement>(null);
  useEffect(() => { if (hash === '#privacidad') privacy.current?.scrollIntoView({ block: 'start' }); }, [hash]);
  const update = (profile: Partial<AppData['profile']>) => { setChanges(current => ({ ...current, ...profile })); setSaved(false); };
  return <div className="flow">
    <Title title="Configuración" sub="Administra tu perfil, los avisos y la apariencia de ADAM IA." action={<Link className="button secondary" to="/cuenta">Cuenta y contraseña</Link>}/>
    <form className="settings-form" onSubmit={async event => {
      event.preventDefault();
      const name = normalizeProfileName(draft.name);
      if (!name) return;
      const privacyChanges = [changes.chatAcademic, changes.chatHistory, changes.chatStudyMemory].some(value => value !== undefined);
      const permissions = privacyChanges ? { chatAcademic: draft.chatAcademic, chatHistory: draft.chatHistory, chatStudyMemory: draft.chatStudyMemory } : {};
      if (await updateProfile({ ...changes, ...permissions, name })) { setChanges({}); setSaved(true); }
    }}>
      <div className="split">
        <Card><SectionHead icon={BookOpen} title="Mi perfil"/>
          <label>Nombre o apodo<input required maxLength={120} autoComplete="nickname" value={draft.name} onChange={event => update({ name: event.target.value })}/></label>
          <label>Correo<input type="email" readOnly value={draft.email}/></label>
          <label>Período académico<input maxLength={30} value={draft.semester} onChange={event => update({ semester: event.target.value })}/></label>
        </Card>
        <Card><SectionHead icon={Settings2} title="Preferencias"/>
          <label><span id="settings-theme-label">Tema</span><select aria-labelledby="settings-theme-label" value={draft.theme} onChange={event => update({ theme: event.target.value as 'dark' | 'light' })}><option value="dark">Oscuro</option><option value="light">Claro</option></select></label>
          <AccentSetting/>
          <label className="check"><input type="checkbox" checked={draft.notifications} onChange={event => update({ notifications: event.target.checked })}/> Mostrar avisos académicos</label>
        </Card>
      </div>
      <div id="privacidad" ref={privacy}><Card>
        <SectionHead icon={Shield} title="Privacidad del asistente"/>
        <label className="check"><input type="checkbox" checked={draft.chatAcademic}
          onChange={event => update({ chatAcademic: event.target.checked })}/> Permitir que AdamIA use mis cursos, notas, tareas, exámenes y asistencia para personalizar respuestas</label>
        <p className="assistant-status">Marca los permisos que quieras conceder y guarda tus cambios. Con el contexto académico activo, AdamIA puede incluir tus datos académicos al consultar un proveedor de IA autorizado. Puedes retirar cada permiso desde aquí.</p>
        <label className="check"><input type="checkbox" checked={draft.chatStudyMemory}
          onChange={event => update({ chatStudyMemory: event.target.checked })}/> Usar y gestionar mi memoria de estudio</label>
        <label className="check"><input type="checkbox" checked={draft.chatHistory}
          onChange={event => update({ chatHistory: event.target.checked })}/> Usar conversaciones y análisis privados anteriores</label>
        <p className="assistant-status">Estas preferencias se guardan en tu cuenta. AdamIA te pedirá confirmar antes de cambiar tus datos.</p>
      </Card></div>
      <div className="actions"><button type="submit" className="button" disabled={pending || !normalizeProfileName(draft.name)}>Guardar cambios <ArrowRight size={16}/></button>{saved && <span className="success" role="status"><CircleCheck size={17}/> Cambios guardados</span>}</div>
    </form>
    {user && <Card><StudyMemoryEditor key={user.id} userId={user.id}/></Card>}
    <Card><SectionHead title="Instalar AdamIA"/><InstallApp/></Card>
  </div>;
}
