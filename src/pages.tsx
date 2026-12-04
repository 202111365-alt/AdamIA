import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Bell, BookOpen, ChartNoAxesCombined, Check,
  CircleCheck, ClipboardCheck, ExternalLink, FileText, Grid2X2, Library, List,
  Link2, Pencil, Plus, Search, Settings2, Shield, ShieldAlert, Sparkles, Star, Trash2, Video,
} from 'lucide-react';

import { BrandMark, Card, CountStrip, Empty, Modal, ProgressBar, SectionHead, Title } from './components';
import { OrbitArtwork } from './dashboard';
import { dateKey, formatDate } from './dates';
import { AccentSetting } from './appearance';
import { ReminderEditor } from './academic/reminders';
import { normalizeProfileName } from './academic/profile-name';
import { InstallApp } from './pwa';
import { chatCapabilities, decideChatProposal, listChatProposals, requestChat, type ChatCapabilities, type ChatProposal } from './academic/chat';
import { academicIntent, availabilityQuestion, isAvailabilityReply } from './academic/agent-request';
import { AgentExecutionDetails } from './academic/agent-execution-details';
import { attachmentProblem } from './academic/attachments';
import { ChatComposer } from './academic/chat-composer';
import { localAssistant } from './supabase';
import { StudyMemoryEditor } from './academic/study-memory';
import { useAuth } from './auth/session';
import { statusOf, useData } from './store';
import type { AppData, Course, Priority, Resource, Status, Task } from './types';

const taskStates: Status[] = ['Pendiente', 'En progreso', 'Completada'];
const priorities: Priority[] = ['Alta', 'Media', 'Baja'];
const resourceTypes: Resource['type'][] = ['PDF', 'Video', 'Enlace', 'Nota'];
const resourceIcons = { PDF: FileText, Video, Enlace: Link2, Nota: BookOpen };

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
  const [creating, setCreating] = useState(false);
  const courses = data.courses.filter(course => matches(course.name, query) && (
    filter === 'Todos' || (filter === 'Favoritos' && course.favorite) ||
    (filter === 'En curso' && course.progress < 100) || (filter === 'Completados' && course.progress === 100)
  ));
  return <div className="flow">
    <Title title="Mis cursos" sub="Revisa tus materias, materiales y avances." action={<button className="button" onClick={() => setCreating(true)}><Plus size={18}/> Nuevo curso</button>}/>
    <div className="toolbar">
      <SearchField label="Buscar cursos" value={query} onChange={setQuery}/>
      <FilterButtons label="Filtrar cursos" items={['Todos', 'En curso', 'Completados', 'Favoritos']} selected={filter} onChange={setFilter}/>
      <button className="icon-button secondary" aria-label={grid ? 'Cambiar a vista de lista' : 'Cambiar a vista de cuadrícula'} onClick={() => setGrid(!grid)}>{grid ? <List size={19}/> : <Grid2X2 size={18}/>}</button>
    </div>
    {courses.length ? <div className={grid ? 'collection course-grid' : 'collection course-grid list-view'}>{courses.map(course => <Link className="card course-tile" key={course.id} to={`/cursos/${course.id}`}>
      <div className="tile-top"><span className="course-symbol" style={{ color: course.color }}><BookOpen size={22}/></span>{course.favorite && <Star className="favorite" size={17} aria-label="Favorito"/>}</div>
      <div className="tile-copy"><h2>{course.name}</h2><p>{course.teacher}</p></div>
      <div className="tile-progress"><div><span>Avance</span><strong>{course.progress}%</strong></div><ProgressBar value={course.progress} label={course.name}/></div>
      <span className="tile-link">Ver curso <ArrowUpRight size={17}/></span>
    </Link>)}</div> : <Card><Empty>{data.courses.length ? 'No hay cursos que coincidan con tu búsqueda.' : 'Agrega tu primer curso para organizar sus tareas y calificaciones.'}</Empty></Card>}
    {creating && <CourseEditor onClose={() => setCreating(false)}/>}
  </div>;
}

export function CourseDetail() {
  const { id } = useParams();
  const { data, deleteCourse, pending } = useData();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const course = data.courses.find(item => item.id === id);
  if (!course) return <div className="flow"><Title title="Curso no encontrado" sub="El curso solicitado no está disponible."/><Link className="text-link" to="/cursos"><ArrowLeft size={16}/> Volver a cursos</Link></div>;
  const tasks = data.tasks.filter(task => task.courseId === course.id);
  const resources = data.resources.filter(resource => resource.courseId === course.id);

  return <div className="flow">
    <div className="section-head"><Link to="/cursos" className="text-link back-link"><ArrowLeft size={16}/> Mis cursos</Link>
      <div className="actions"><button className="button secondary" onClick={() => setEditing(true)}><Pencil size={16}/> Editar curso</button>
        <button className="icon-button danger" aria-label="Eliminar curso" onClick={() => setRemoving(true)}><Trash2 size={16}/></button></div></div>
    <section className="course-banner">
      <div><span className="course-symbol" style={{ color: course.color }}><BookOpen size={23}/></span><h1>{course.name}</h1><p>{course.description}</p><small>{[course.teacher, data.profile.semester].filter(Boolean).join(' · ')}</small></div>
      <div className="course-score"><strong>{course.progress}%</strong><span>del curso completado</span><ProgressBar value={course.progress}/></div>
    </section>
    <div className="split">
      <Card><SectionHead icon={BookOpen} title="Temas y unidades"/>{course.units.length ? course.units.map((unit, index) => <div className="row unit-row" key={`${index}-${unit}`}><span className="unit-number">{index + 1}</span><strong>{unit}</strong></div>) : <Empty>Aún no hay unidades.</Empty>}</Card>
      <Card><SectionHead icon={ChartNoAxesCombined} title="Resumen académico"/><div className="course-summary"><strong>{course.grade?.toFixed(2) ?? '—'}<small> / 20</small></strong><span>Calificación actual</span></div><p>{tasks.filter(task => task.status === 'Completada').length} de {tasks.length} tareas completadas</p>
        <div className="actions"><Link className="button secondary" to={`/notas?curso=${course.id}`}>Ver calificaciones</Link>
          <Link className="button secondary" to={`/asistente?curso=${course.id}`}><Sparkles size={16}/> Preguntar sobre este curso</Link></div></Card>
    </div>
    <div className="split">
      <Card><SectionHead icon={ClipboardCheck} title="Tareas del curso"/>
        {tasks.length ? tasks.map(task => <Link className="row related-row" key={task.id} to={`/tareas?tarea=${task.id}`}><strong>{task.title}</strong><span className="pill neutral">{statusOf(task)}</span></Link>) : <Empty>Aún no hay tareas.</Empty>}
      </Card>
      <Card><SectionHead icon={Library} title="Materiales del curso"/>
        {resources.length ? resources.map(resource => <Link className="row related-row" key={resource.id} to={`/recursos?recurso=${resource.id}`}><strong>{resource.title}</strong><span className="pill neutral">{resource.type}</span></Link>) : <Empty>Aún no hay materiales.</Empty>}
      </Card>
    </div>
    {editing && <CourseEditor course={course} onClose={() => setEditing(false)}/>}
    {removing && <ConfirmRemoval title="Eliminar curso" onClose={() => setRemoving(false)} pending={pending}
      onRemove={async () => { if (await deleteCourse(course.id)) navigate('/cursos'); }}>
      <p>Se eliminará «{course.name}» junto con sus tareas, eventos, recordatorios, recursos y calificaciones asociados.</p>
    </ConfirmRemoval>}
  </div>;
}

function CourseEditor({ course, onClose }: { course?: Course; onClose: () => void }) {
  const { saveCourse, pending } = useData();
  const [draft, setDraft] = useState(() => course || { id: crypto.randomUUID(), name: '', teacher: '', description: '', units: [], color: '#778c46', favorite: false, grade: null, progress: 0 });
  const [units, setUnits] = useState(draft.units.join('\n'));
  const parsedUnits = units.split('\n').map(unit => unit.trim()).filter(Boolean);
  return <Modal title={course ? 'Editar curso' : 'Nuevo curso'} onClose={onClose}>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (draft.name.trim() && parsedUnits.length <= 100 && await saveCourse({ ...draft, name: draft.name.trim(), units: parsedUnits })) onClose();
    }}>
      <label>Nombre del curso<input required maxLength={160} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })}/></label>
      <label>Docente<input maxLength={160} value={draft.teacher} onChange={event => setDraft({ ...draft, teacher: event.target.value })}/></label>
      <label>Descripción<textarea rows={2} maxLength={4000} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })}/></label>
      <label>Unidades, una por línea<textarea rows={3} value={units} onChange={event => setUnits(event.target.value)}/></label>
      <div className="actions"><label>Color<input type="color" value={draft.color} onChange={event => setDraft({ ...draft, color: event.target.value })}/></label>
        <label className="check"><input type="checkbox" checked={draft.favorite} onChange={event => setDraft({ ...draft, favorite: event.target.checked })}/> Favorito</label></div>
      {parsedUnits.length > 100 && <p className="notice" role="alert">Puedes registrar hasta 100 unidades.</p>}
      <button className="button" disabled={pending || !draft.name.trim() || parsedUnits.length > 100}>Guardar curso</button>
    </form>
  </Modal>;
}

export function Tasks() {
  const { data, saveTask, deleteTask, pending } = useData();
  const [modal, setModal] = useState<Task | null | undefined>();
  const [remove, setRemove] = useState<Task | null>(null);
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState('Todas');
  const query = params.get('q') || '';
  const selectedId = params.get('tarea');
  const statuses = [...taskStates, 'Vencida'];
  const tasks = data.tasks.filter(task => selectedId ? task.id === selectedId : matches(task.title, query) && (filter === 'Todas' || statusOf(task) === filter));
  const taskStatusClass = (task: Task) => ({ Pendiente: 'neutral', 'En progreso': 'medium', Completada: 'low', Vencida: 'high' }[statusOf(task)]);
  const changeFilter = (status: string) => { if (selectedId) setParams({}); setFilter(status); };

  return <div className="flow">
    <Title title="Mis tareas" sub="Prioriza tus entregas y registra el avance de cada actividad."
      action={<button className="button" onClick={() => setModal(null)}><Plus size={18}/> Nueva tarea</button>}/>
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
    <Title title="Recursos de estudio" sub="Encuentra guías, enlaces y apuntes por curso."
      action={<button className="button" onClick={() => setModal(null)}><Plus size={18}/> Agregar recurso</button>}/>
    <div className="toolbar">
      <SearchField label="Buscar recursos" value={query} onChange={value => { setParams(value ? { q: value } : {}, { replace: true }); setPage(1); }}/>
      <FilterButtons label="Tipo de recurso" items={['Todos', ...resourceTypes]} selected={selectedId ? '' : type} onChange={value => { if (selectedId) setParams({}); setType(value); setPage(1); }}/>
      {selectedId && <Link className="button secondary" to="/recursos">Ver todos los recursos</Link>}
    </div>
    {shown.length ? <div className="collection">{shown.map(resource => {
      const Icon = resourceIcons[resource.type];
      const url = resource.url && /^(https?):\/\//i.test(resource.url) ? resource.url : undefined;
      return <Card key={resource.id} className="resource-tile">
        <div className="tile-top"><span className="resource-symbol"><Icon size={21}/></span><span className="pill neutral">{resource.type}</span>{resource.favorite && <Star className="favorite" size={17} aria-label="Favorito"/>}</div>
        <div className="tile-copy"><h2>{resource.title}</h2><p>{data.courses.find(course => course.id === resource.courseId)?.name}</p></div>
        {resource.content && <p className="resource-note">{resource.content}</p>}
        <div className="resource-footer">{url && <a className="text-link" href={url} target="_blank" rel="noreferrer">Abrir recurso <ExternalLink size={15}/></a>}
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

function ResourceModal({ resource, onClose, onSave }: { resource: Resource | null; onClose: () => void; onSave: (resource: Resource) => Promise<boolean> }) {
  const { data, pending } = useData();
  const [draft, setDraft] = useState<Resource>(() => resource || ({ id: crypto.randomUUID(), title: '', courseId: data.courses[0]?.id || '', type: 'Enlace', favorite: false, url: '' }));
  return <Modal title={resource ? 'Editar recurso' : 'Agregar recurso'} onClose={onClose}>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (!draft.title.trim()) return;
      const url = draft.url?.trim() || undefined;
      const content = draft.type === 'Nota' ? draft.content?.trim() || undefined : undefined;
      if ((url || content) && await onSave({ ...draft, title: draft.title.trim(), url, content })) onClose();
    }}>
      <label>Título<input autoFocus required maxLength={200} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })}/></label>
      <div className="form-grid">
        <label>Curso<select value={draft.courseId} onChange={event => setDraft({ ...draft, courseId: event.target.value })}>
          <option value="">Sin curso</option>{data.courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
        </select></label>
        <label>Tipo<select value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as Resource['type'] })}>{resourceTypes.map(type => <option key={type}>{type}</option>)}</select></label>
      </div>
      <label>{draft.type === 'Nota' ? 'URL opcional' : 'URL del recurso'}<input type="url" pattern="https?://.+" maxLength={2048} required={draft.type !== 'Nota'} placeholder="https://…" value={draft.url || ''} onChange={event => setDraft({ ...draft, url: event.target.value })}/></label>
      {draft.type === 'Nota' && <label>Contenido<textarea rows={5} maxLength={20000} value={draft.content || ''} onChange={event => setDraft({ ...draft, content: event.target.value })}/></label>}
      <label className="check"><input type="checkbox" checked={draft.favorite} onChange={event => setDraft({ ...draft, favorite: event.target.checked })}/> Marcar como favorito</label>
      <div className="actions modal-actions"><button type="button" className="button secondary" onClick={onClose}>Cancelar</button><button type="submit" className="button" disabled={pending || !draft.title.trim() || (draft.type === 'Nota' && !draft.content?.trim() && !draft.url?.trim())}>Guardar recurso</button></div>
    </form>
  </Modal>;
}

function ConfirmRemoval({ title, children, onClose, onRemove, pending }: { title: string; children: React.ReactNode; onClose: () => void; onRemove: () => Promise<void>; pending: boolean }) {
  return <Modal title={title} onClose={onClose}>{children}<div className="actions modal-actions">
    <button className="button secondary" onClick={onClose}>Cancelar</button>
    <button className="button danger-button" disabled={pending} onClick={() => void onRemove()}>{title}</button>
  </div></Modal>;
}

export function Assistant() {
  const [params, setParams] = useSearchParams();
  const { data, saveMessage, deleteThread, refresh, pending } = useData();
  const course = data.courses.find(item => item.id === params.get('curso'));
  const thread = data.threads.find(item => item.id === params.get('chat'));
  const history = data.messages.filter(item => item.threadId === thread?.id);
  const [message, setMessage] = useState(params.get('accion') === 'plan' ? 'Crea un plan de estudio' : course ? `Quiero revisar el curso «${course.name}». ` : '');
  const [status, setStatus] = useState('');
  const [generating, setGenerating] = useState(false);
  const [partialAnswer, setPartialAnswer] = useState('');
  const [removing, setRemoving] = useState(false);
  const [capabilities, setCapabilities] = useState<ChatCapabilities | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [retry, setRetry] = useState<{ messageId: string; files: File[] } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  const dragDepth = useRef(0);
  const historyPanel = useRef<HTMLDivElement>(null);
  const nearEnd = useRef(true);
  const activeThread = useRef<string | undefined>(undefined);
  const sending = useRef(false);
  const [proposals, setProposals] = useState<ChatProposal[]>([]);
  const [confirming, setConfirming] = useState<ChatProposal | null>(null);
  const [deciding, setDeciding] = useState(false);
  const configured = import.meta.env.VITE_ADAM_AI_ENABLED === 'true';
  const provider = capabilities?.available === true;
  const busy = pending || generating || deciding;
  const localHint = capabilities?.localStatus === 'credentials'
    ? 'Configura la clave de servidor de Supabase en .env.adam-chat.local y reinicia el backend.'
    : capabilities?.localStatus === 'model' ? 'Inicia el modelo local con el alias configurado para AdamIA.'
      : 'Inicia el backend local de AdamIA.';
  const prompts = ['Explícame un tema', 'Resuelve un ejercicio paso a paso', 'Ayúdame a priorizar tareas', 'Crea un plan de estudio'];
  const lastMessage = history.at(-1);
  const lastReply = history.filter(item => item.role === 'assistant').at(-1);
  const waitingForAvailability = lastReply?.agentExecution?.status === 'needs_input' && lastReply.content.includes(availabilityQuestion);
  const plannerCanAnswer = (question: string) => Boolean(capabilities?.academicAgents &&
    (academicIntent(question) || (waitingForAvailability && isAvailabilityReply(question))));
  const plannerPrompt = !files.length && plannerCanAnswer(message);
  const plannerRetry = lastMessage?.role === 'user' && plannerCanAnswer(lastMessage.content);
  const attachmentMarker = '\n\nArchivos adjuntos:\n';
  const needsFiles = lastMessage?.content.includes(attachmentMarker) && retry?.messageId !== lastMessage.id;
  const latestActivity = new Map(data.messages.map(item => [item.threadId, item.createdAt]));
  const threads = [...data.threads].sort((a, b) =>
    (latestActivity.get(b.id) || b.createdAt).localeCompare(latestActivity.get(a.id) || a.createdAt));

  function scrollToEnd() {
    const panel = historyPanel.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
    nearEnd.current = true;
    setAwayFromEnd(false);
  }

  useEffect(() => {
    const changedThread = activeThread.current !== thread?.id;
    activeThread.current = thread?.id;
    if (changedThread || nearEnd.current) scrollToEnd();
  }, [thread?.id, lastMessage?.id, proposals, partialAnswer]);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    let latest = 0;
    const check = () => {
      const request = ++latest;
      void chatCapabilities().then(result => {
        if (active && request === latest) setCapabilities(result);
      }).catch(() => {
        if (active && request === latest) setCapabilities(null);
      });
    };
    check();
    if (localAssistant) window.addEventListener('focus', check);
    return () => {
      active = false;
      if (localAssistant) window.removeEventListener('focus', check);
    };
  }, [configured]);

  useEffect(() => {
    if (!configured || !thread?.id) return;
    let active = true;
    void listChatProposals(thread.id).then(result => { if (active) setProposals(result); }).catch(error => {
      if (active && error?.code !== 'PGRST205') setStatus('No se pudieron consultar las propuestas de esta conversación.');
    });
    return () => { active = false; };
  }, [configured, thread?.id, lastMessage?.id]);

  function chooseThread(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set('chat', id);
    else next.delete('chat');
    setParams(next, { replace: true });
    setStatus('');
  }

  function switchThread(id: string) {
    setMessage('');
    setFiles([]);
    setRetry(null);
    chooseThread(id);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || sending.current || (files.length && !provider)) return;
    const prompt = message.trim() || (files.length ? 'Analiza los archivos adjuntos.' : '');
    if (!prompt) return;
    if (files.length && prompt.length > 11100) { setStatus('Acorta el comentario a 11 100 caracteres para enviarlo con los archivos.'); return; }
    const question = files.length ? `${prompt}${attachmentMarker}${files.map(file => `• ${file.name}`).join('\n')}` : prompt;
    sending.current = true;
    try {
      setStatus('');
      const saved = await saveMessage(thread?.id || null, question);
      if (!saved) return;
      scrollToEnd();
      chooseThread(saved.threadId);
      setMessage('');
      setFiles([]);
      setRetry({ messageId: saved.messageId, files });
      if (!provider && !plannerPrompt) { setStatus('Pregunta guardada en tu historial. El proveedor de IA aún no está activado.'); return; }
      await requestAnswer(saved.messageId, files, plannerPrompt);
    } finally { sending.current = false; }
  }

  function addFiles(incoming: File[]) {
    if (!incoming.length || busy || sending.current) return;
    if (!provider || !capabilities) { setStatus('Inicia el asistente para adjuntar archivos.'); return; }
    const next = [...files];
    for (const file of incoming) {
      if (!next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) next.push(file);
    }
    const problem = attachmentProblem(next, capabilities);
    if (problem) { setStatus(problem); return; }
    setFiles(next);
    setStatus('');
  }

  async function requestAnswer(messageId: string, attachments: File[] = [], planner = false) {
    if ((!provider && !planner) || generating) return;
    setGenerating(true);
    setPartialAnswer('');
    setStatus('Preparando respuesta…');
    try {
      const problem = await requestChat(messageId, course?.id, attachments, delta => setPartialAnswer(current => current + delta));
      if (problem) {
        if ([409, 429].includes(problem.status)) await refresh();
        setStatus(problem.message);
        return;
      }
      const loaded = await refresh();
      setRetry(null);
      setStatus(loaded ? '' : 'La respuesta se guardó. Recarga el historial para verla.');
    } catch {
      setStatus('Tu pregunta quedó guardada. El proveedor no pudo responder en este momento.');
    } finally {
      setPartialAnswer('');
      setGenerating(false);
    }
  }

  async function decide(proposal: ChatProposal, approve: boolean) {
    setDeciding(true);
    setStatus('');
    try {
      const outcome = await decideChatProposal(proposal.id, approve);
      setProposals(current => current.map(item => item.id === proposal.id ? { ...item, status: outcome } : item));
      setConfirming(null);
      if (outcome === 'applied' && !await refresh()) setStatus('Se aplicó el cambio. Recarga el espacio para ver los datos actualizados.');
    } catch {
      setStatus('No se pudo verificar el estado del cambio. Vuelve a intentarlo.');
      setConfirming(null);
    } finally { setDeciding(false); }
  }

  return <div className="flow assistant-page">
    <Title title="Asistente ADAM IA" sub="Prepara preguntas, ejercicios y planes de estudio."/>
    <div className={`assistant-drop${dragging ? ' is-dragging' : ''}`}
      onDragEnter={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current++;
        if (!busy) setDragging(true);
      }}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = busy || !provider ? 'none' : 'copy';
      }}
      onDragLeave={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        addFiles(Array.from(event.dataTransfer.files));
      }}>
    <Card className="assistant">
      <div className="assistant-top"><span><span className="assistant-brand"><BrandMark/></span><strong>ADAM IA</strong></span>
        <div className="assistant-utilities"><span className="pill neutral"><i/> {provider ? 'IA habilitada' : capabilities?.academicAgents ? 'Planificador disponible' : 'Historial disponible'}</span>
          <Link className="icon-button" aria-label="Privacidad del asistente" title="Privacidad del asistente" to="/configuracion#privacidad"><Shield size={17}/></Link></div></div>
      <div className="assistant-history-toolbar">
        <label className="inline-select" htmlFor="chat-history">Conversaciones
          <select id="chat-history" disabled={generating || pending || deciding} value={thread?.id || ''} onChange={event => switchThread(event.target.value)}>
            <option value="">Nueva conversación</option>
            {threads.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        {thread && <div className="actions"><button className="button secondary" disabled={generating || pending || deciding} onClick={() => switchThread('')}>Nueva conversación</button>
          <button className="icon-button danger" disabled={generating || pending} aria-label="Eliminar conversación" onClick={() => setRemoving(true)}><Trash2 size={16}/></button></div>}
      </div>
      {thread ? <div ref={historyPanel} className="assistant-history" role="region" tabIndex={0} aria-label="Mensajes de la conversación"
        onScroll={event => {
          const panel = event.currentTarget;
          nearEnd.current = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 85;
          setAwayFromEnd(!nearEnd.current);
        }}>
        {history.map(item => <article className={`conversation-message ${item.role}`} key={item.id}>
          <strong>{item.role === 'user' ? 'Tú' : 'ADAM IA'}</strong><p>{item.content}</p>
          {item.agentExecution && <AgentExecutionDetails execution={item.agentExecution}/>}
          {proposals.filter(proposal => proposal.message_id === item.id).map(proposal => <div className="assistant-proposal" key={proposal.id}>
            <ProposalDetails proposal={proposal}/>
            {proposal.status === 'pending' ? <div className="actions">
              <button className="button secondary" disabled={deciding || generating} onClick={() => setConfirming(proposal)}>Revisar y confirmar</button>
              <button className="button secondary" disabled={deciding || generating} onClick={() => void decide(proposal, false)}>Descartar</button>
            </div> : <p>{proposal.status === 'applied' ? 'Cambio aplicado.' : proposal.status === 'declined' ? 'Propuesta descartada.' : 'La propuesta caducó o el registro cambió.'}</p>}
          </div>)}
        </article>)}
        {partialAnswer && history.at(-1)?.role === 'user' && <article className="conversation-message assistant" aria-busy="true">
          <strong>ADAM IA</strong><p>{partialAnswer}</p>
        </article>}
      </div> : <div className="assistant-content">
        <OrbitArtwork className="assistant-orbit"/>
        <div className="assistant-welcome">
          <span className="hero-symbol"><Sparkles size={23}/></span>
          <h2>¿Qué quieres estudiar?</h2>
          <p>{course ? `Estás preparando una consulta sobre ${course.name}.` : 'Elige una idea para empezar o escribe tu propia pregunta.'}</p>
          <div className="prompt-grid">{prompts.map(prompt => <button key={prompt} className="button secondary" onClick={() => {
            const subject = prompt === prompts[3] && capabilities?.academicAgents ? 'Analiza mis calificaciones y organiza un horario de estudio.'
              : course ? `${prompt} del curso «${course.name}»` : prompt;
            setMessage(prompt === prompts[2] && !data.profile.chatAcademic ? `${subject}. Estas son las tareas y sus fechas: ` : subject);
            setStatus('');
          }}>{prompt}<ArrowUpRight size={15}/></button>)}</div>
        </div>
      </div>}
      <div className="assistant-composer">
        {thread && awayFromEnd && <button className="button secondary chat-latest" onClick={scrollToEnd}><ArrowDown size={15}/> Ir al final</button>}
        {status && !partialAnswer && <p role="status" className="notice"><ShieldAlert size={19}/> {status}</p>}
        {(provider || plannerRetry) && lastMessage?.role === 'user' && !generating && (needsFiles
          ? <p className="assistant-status">Vuelve a adjuntar los archivos en un nuevo mensaje para retomar el análisis.</p>
          : <button className="button secondary" disabled={busy} onClick={() => void requestAnswer(lastMessage.id, retry?.messageId === lastMessage.id ? retry.files : [], plannerRetry)}>Solicitar respuesta</button>)}
        {!provider && !status && <p className="assistant-status">{capabilities?.academicAgents ? 'Puedes pedir un análisis de tus notas o un plan de estudio desde el chat.' : localAssistant
          ? `Puedes guardar preguntas. ${localHint}`
          : 'Tus preguntas se guardan en el historial. Las respuestas de IA requieren un proveedor activo.'}</p>}
        <ChatComposer files={files} value={message} onChange={setMessage} onAdd={addFiles} onSubmit={submit}
          onRemove={index => { setFiles(current => current.filter((_, position) => position !== index)); setStatus(''); }}
          capabilities={capabilities} online={provider || plannerPrompt} busy={busy}/>
      </div>
    </Card>
    {dragging && <div className="assistant-drop-indicator" aria-hidden="true">Suelta los archivos para adjuntarlos</div>}
    </div>
    {confirming && <Modal title={confirming.kind === 'core.batch' ? 'Confirmar acciones' : 'Confirmar cambio académico'} onClose={() => setConfirming(null)}>
      <ProposalDetails proposal={confirming}/><p>Los cambios se guardarán en tu cuenta al confirmar.</p>
      <div className="actions modal-actions"><button className="button secondary" onClick={() => setConfirming(null)}>Cancelar</button>
        <button className="button" disabled={deciding} onClick={() => void decide(confirming, true)}>Aplicar cambio</button></div>
    </Modal>}
    {removing && thread && <ConfirmRemoval title="Eliminar conversación" pending={pending} onClose={() => setRemoving(false)} onRemove={async () => {
      if (await deleteThread(thread.id)) { setRemoving(false); switchThread(''); }
    }}><p>Se eliminarán permanentemente todos los mensajes de «{thread.title}».</p></ConfirmRemoval>}
  </div>;
}

function ProposalDetails({ proposal }: { proposal: ChatProposal }) {
  if (proposal.kind === 'core.batch') return <div>{proposal.payload.actions.map((action, index) => <p key={index}>{action.summary}</p>)}</div>;
  const subject = `«${proposal.payload.title}»${proposal.payload.courseName ? ` en ${proposal.payload.courseName}` : ''}`;
  const text = proposal.kind === 'task.create'
    ? `Crear ${subject} para el ${formatDate(proposal.payload.due)}, prioridad ${proposal.payload.priority}.`
    : `Cambiar ${subject} de ${proposal.payload.expectedScore} a ${proposal.payload.score} sobre 20.`;
  return <p>{text}</p>;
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
    <Title title="Configuración" sub="Administra tu perfil, los avisos y la apariencia de ADAM IA."/>
    <form className="settings-form" onSubmit={async event => {
      event.preventDefault();
      const name = normalizeProfileName(draft.name);
      if (!name) return;
      if (await updateProfile({ ...changes, name })) { setChanges({}); setSaved(true); }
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
          onChange={event => update({ chatAcademic: event.target.checked })}/> Usar mi contexto académico y preparar acciones</label>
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
