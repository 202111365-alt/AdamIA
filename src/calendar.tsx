import { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, Empty, Modal, SectionHead, Title } from './components';
import { addDays, asDate, dateKey, formatDate, formatLongDate } from './dates';
import { useData } from './store';
import type { EventItem } from './types';

const views = ['Mes', 'Semana', 'Día'] as const;
const eventTypes: EventItem['type'][] = ['Clase', 'Examen', 'Tarea', 'Estudio'];
const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const monthFormat = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' });
const eventSource = (event: EventItem) => event.academicPost ? 'Docente' : event.source === 'assistant' ? 'AdamIA' : 'Personal';

function overlappingEvent(event: EventItem, events: EventItem[]) {
  if (event.type === 'Tarea') return undefined;
  const starts = Date.parse(`${event.date}T${event.time}Z`);
  return events.find(other => other.id !== event.id && other.type !== 'Tarea'
    && Math.abs(Date.parse(`${other.date}T${other.time}Z`) - starts) < 60 * 60 * 1000);
}

function readRouteDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const result = asDate(value);
  return dateKey(result) === value ? result : null;
}

export function Calendar() {
  const { data } = useData();
  const [params] = useSearchParams();
  const routeDate = params.get('fecha') ?? '';
  const [cursor, setCursor] = useState(() => readRouteDate(routeDate) ?? new Date());
  useEffect(() => {
    const requested = readRouteDate(routeDate);
    if (requested) setCursor(requested);
  }, [routeDate]);
  const [view, setView] = useState<typeof views[number]>('Mes');
  const [modal, setModal] = useState<EventItem | null | undefined>();
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const last = new Date(year, month + 1, 0);
  const gridDays = Math.ceil(((first.getDay() + 6) % 7 + last.getDate()) / 7) * 7;
  const dates = Array.from({ length: gridDays }, (_, index) => addDays(start, index));
  const selected = dateKey(cursor);
  const today = dateKey();
  const weekStart = addDays(cursor, -((cursor.getDay() + 6) % 7));
  const rangeStart = view === 'Semana' ? dateKey(weekStart) : selected;
  const rangeEnd = view === 'Semana' ? dateKey(addDays(weekStart, 6)) : selected;
  const sortedEvents = [...data.events].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const selectedEvent = modal?.academicPost ? data.events.find(event => event.id === modal.id) : modal;
  const agenda = sortedEvents.filter(event => event.date >= rangeStart && event.date <= rangeEnd);
  const changePeriod = (delta: number) => {
    setCursor(view === 'Mes' ? new Date(year, month + delta, 1) : addDays(cursor, delta * (view === 'Semana' ? 7 : 1)));
  };

  return <div className="flow">
    <Title title="Calendario académico" sub="Consulta clases, exámenes, entregas y sesiones de estudio."
      action={<button className="button" onClick={() => setModal(null)}><Plus size={18}/> Agregar evento</button>}/>
    <Card className="calendar-card">
      <div className="calendar-toolbar">
        <div className="calendar-period"><button className="icon-button" aria-label="Período anterior" onClick={() => changePeriod(-1)}><ChevronLeft size={20}/></button>
          <h2>{view === 'Día' ? formatLongDate(cursor) : view === 'Semana' ? `${formatDate(rangeStart)} – ${formatDate(rangeEnd)}` : monthFormat.format(cursor)}</h2>
          <button className="icon-button" aria-label="Período siguiente" onClick={() => changePeriod(1)}><ChevronRight size={20}/></button></div>
        <div className="calendar-controls"><button className="button secondary" onClick={() => setCursor(new Date())}>Hoy</button>
          <div className="segments" role="group" aria-label="Vista del calendario">{views.map(option => <button key={option} aria-pressed={option === view} onClick={() => setView(option)}>{option}</button>)}</div>
        </div>
      </div>
      {view === 'Mes' && <div className="month-grid">
        {weekdays.map(day => <div className="weekday" key={day}>{day}</div>)}
        {dates.map(date => {
          const key = dateKey(date);
          const events = sortedEvents.filter(event => event.date === key);
          return <div key={key} className={`calendar-day ${date.getMonth() !== month ? 'outside' : ''} ${key === selected ? 'selected' : ''}`}>
            <button className="day-number" aria-label={`${formatLongDate(date)}${events.length ? `, ${events.length} eventos` : ''}`} aria-current={key === today ? 'date' : undefined} aria-pressed={key === selected}
              onClick={() => setCursor(date)}>{date.getDate()}</button>
            <div className="day-events">{events.map(event => <button key={event.id} className={`calendar-event ${event.type.toLowerCase()}`} title={`${event.time} · ${event.title} · ${eventSource(event)}`} onClick={() => setModal(event)}><i/><span>{event.time} · {event.title}</span></button>)}</div>
            <span className="day-dots" aria-hidden="true">{events.slice(0, 3).map(event => <i key={event.id} className={event.type.toLowerCase()}/>)}</span>
          </div>;
        })}
      </div>}
      <div className="calendar-agenda">
        <SectionHead icon={CalendarDays} title={view === 'Semana' ? 'Agenda semanal' : formatLongDate(cursor)}/>
        {agenda.length ? agenda.map(event => <button key={event.id} className="row agenda-event" onClick={() => setModal(event)}>
          <span className={`agenda-icon ${event.type.toLowerCase()}`}><CalendarDays size={17}/></span><span><strong>{event.title}</strong><small>{formatDate(event.date)} · {event.time} · {eventSource(event)}</small></span><span className={`pill ${event.type.toLowerCase()}`}>{event.type}</span>
        </button>) : <Empty>No hay eventos para este período.</Empty>}
      </div>
    </Card>
    {selectedEvent !== undefined && <EventModal event={selectedEvent} selected={selected} onClose={() => setModal(undefined)}/>}
  </div>;
}

function EventModal({ event, selected, onClose }: { event: EventItem | null; selected: string; onClose: () => void }) {
  const { data, saveEvent, deleteEvent, pending } = useData();
  const [draft, setDraft] = useState<EventItem>(() => event || { id: crypto.randomUUID(), title: '', date: selected, time: '09:00', type: 'Clase' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const conflict = overlappingEvent(event?.academicPost ? event : draft, data.events);
  if (event?.academicPost) return <Modal title={event.title} onClose={onClose}>
    <p>{event.type} · Publicación docente · {formatLongDate(asDate(event.date))}{event.type === 'Examen' && ` · ${event.time}`}</p>
    <p>{data.courses.find(course => course.id === event.courseId)?.name}</p>
    {event.academicPost.description && <p>{event.academicPost.description}</p>}
    {conflict && <p className="notice" role="status">Este examen coincide con «{conflict.title}».</p>}
    {event.type === 'Tarea' && <Link className="button" to={`/tareas?asignada=${event.id}`} onClick={onClose}>Ver tarea asignada</Link>}
  </Modal>;
  if (event?.taskId) return <Modal title={event.title} onClose={onClose}>
    <p>{formatLongDate(asDate(event.date))} · {event.time} · {eventSource(event)}</p>
    <p>Este evento se sincroniza con su tarea.</p>
    <Link className="button" to={`/tareas?tarea=${event.taskId}`} onClick={onClose}>Ver tarea</Link>
  </Modal>;
  if (confirmDelete && event) return <Modal title="Eliminar evento" onClose={() => setConfirmDelete(false)}>
    <p>¿Eliminar «{event.title}» del calendario?</p>
    <div className="actions modal-actions"><button className="button secondary" onClick={() => setConfirmDelete(false)}>Cancelar</button>
      <button className="button danger-button" disabled={pending} onClick={async () => { if (await deleteEvent(event.id)) onClose(); }}>Eliminar evento</button></div>
  </Modal>;
  return <Modal title={event ? 'Editar evento' : 'Agregar evento'} onClose={onClose}>
    {event && <p>{eventSource(event)}</p>}
    <form onSubmit={async form => { form.preventDefault(); if (!conflict && draft.title.trim() && await saveEvent({ ...draft, title: draft.title.trim() })) onClose(); }}>
      <label>Título<input autoFocus required maxLength={200} value={draft.title} onChange={input => setDraft({ ...draft, title: input.target.value })}/></label>
      <div className="form-grid">
        <label>Fecha<input required type="date" value={draft.date} onChange={input => setDraft({ ...draft, date: input.target.value })}/></label>
        <label>Hora<input required type="time" value={draft.time} onChange={input => setDraft({ ...draft, time: input.target.value })}/></label>
        <label>Tipo<select value={draft.type} onChange={input => setDraft({ ...draft, type: input.target.value as EventItem['type'] })}>{eventTypes.map(type => <option key={type}>{type}</option>)}</select></label>
        <label>Curso<select value={draft.courseId || ''} onChange={input => setDraft({ ...draft, courseId: input.target.value || undefined })}><option value="">Sin curso</option>{data.courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}</select></label>
      </div>
      {conflict && <p className="notice" role="status">Este horario coincide con «{conflict.title}». Elige otra hora para guardar.</p>}
      <div className="actions modal-actions">{event && <button type="button" className="icon-button danger" aria-label="Eliminar evento" onClick={() => setConfirmDelete(true)}><Trash2 size={17}/></button>}
        <button type="button" className="button secondary" onClick={onClose}>Cancelar</button><button type="submit" className="button" disabled={pending || !draft.title.trim() || Boolean(conflict)}>Guardar evento</button></div>
    </form>
  </Modal>;
}
