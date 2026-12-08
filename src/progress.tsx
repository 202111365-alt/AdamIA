import { Link, useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { BookOpen, ChartNoAxesCombined, Clock3, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CountStrip, Empty, Modal, ProgressBar, SectionHead, TextLink, Title } from './components';
import { formatDate } from './dates';
import type { StudySession } from './types';
import { useData } from './store';
import { courseProgressLabels, finiteAverage } from './academic/calculations';
import { StudyLog } from './academic/grades';

const chartScore = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export default function Progress() {
  const { data, deleteStudy, pending } = useData();
  const [study, setStudy] = useState<StudySession | null | undefined>();
  const [removing, setRemoving] = useState<StudySession | null>(null);
  const [params, setParams] = useSearchParams();
  const hiddenCourses = new Set(params.getAll('oculto'));
  const visibleCourses = data.courses.filter(course => !hiddenCourses.has(course.id));
  const visibleCourseIds = new Set(visibleCourses.map(course => course.id));
  const chartData = data.grades.filter(grade => visibleCourseIds.has(grade.courseId))
    .sort((a, b) => a.assessedOn.localeCompare(b.assessedOn));
  const done = data.tasks.filter(task => task.status === 'Completada').length;
  const average = finiteAverage(data.courses.map(course => course.grade))?.toFixed(1) ?? '—';
  return <div className="flow">
    <Title title="Mi progreso" sub="Consulta tus calificaciones, hábitos de estudio y avance por curso." action={
      <div className="actions"><Link className="button secondary" to="/notas">Calificaciones</Link>
        <button className="button" onClick={() => setStudy(null)}><Clock3 size={17}/> Registrar estudio</button></div>}/>
    <CountStrip><div className="count-item"><strong>{average}<small> / 20</small></strong><span>Promedio actual</span></div>
      <div className="count-item"><strong>{done}<small> / {data.tasks.length}</small></strong><span>Tareas completadas</span></div>
      <div className="count-item"><strong>{data.studyHours}<small> h</small></strong><span>Horas de estudio</span></div></CountStrip>
    <Card><SectionHead icon={ChartNoAxesCombined} title="Rendimiento académico" detail="Calificaciones por curso y fecha"/>
      {data.courses.length > 0 && <div className="grade-course-filters" role="group" aria-label="Cursos del gráfico">
        {data.courses.map(course => <label key={course.id}>
          <input type="checkbox" checked={!hiddenCourses.has(course.id)} onChange={event => {
            const checked = event.currentTarget.checked;
            if (checked) hiddenCourses.delete(course.id);
            else hiddenCourses.add(course.id);
            const next = new URLSearchParams(params);
            next.delete('oculto');
            for (const id of hiddenCourses) next.append('oculto', id);
            setParams(next, { replace: true, preventScrollReset: true });
          }}/>
          <span className="grade-course-color" style={{ backgroundColor: course.color }} aria-hidden="true"/>
          {course.name}
        </label>)}
      </div>}
      {chartData.length ? <div className="grade-chart"><ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 300 }}>
        <LineChart data={chartData} margin={{ top: 12, right: 20, bottom: 4, left: 0 }} accessibilityLayer>
          <CartesianGrid stroke="var(--border)" vertical={false}/>
          <XAxis dataKey="assessedOn" tickFormatter={formatDate} padding={{ left: 8, right: 8 }}
            axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickMargin={12}/>
          <YAxis domain={[0, 20]} ticks={[0, 5, 10, 15, 20]} tick={{ fill: 'var(--muted)', fontSize: 12 }} width={34} axisLine={false} tickLine={false}/>
          <Tooltip labelFormatter={label => typeof label === 'string' ? formatDate(label) : label}
            formatter={value => typeof value === 'number' ? chartScore.format(value) : value}
            contentStyle={{ background: 'var(--surface-raised)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 10 }}
            itemStyle={{ color: 'var(--text)' }}/>
          {visibleCourses.map(course => <Line key={course.id} dataKey={(grade: (typeof chartData)[number]) => grade.courseId === course.id ? grade.score : null}
            name={course.name} stroke={course.color} strokeWidth={2.5} dot={{ r: 4, fill: 'var(--surface)' }} connectNulls isAnimationActive={false}/>)}
        </LineChart>
      </ResponsiveContainer></div> : <Empty>{visibleCourses.length ? 'Los cursos seleccionados aún no tienen calificaciones.' : 'Selecciona un curso para ver sus calificaciones.'}</Empty>}
    </Card>
    <div className="split">
      <Card><SectionHead icon={BookOpen} title="Avance por curso"/>{data.courses.length ? data.courses.map(course => <Link className="course-progress" key={course.id}
        to={`/cursos/${course.id}`} state={{ fromProgress: true }}>
        <div><span className="course-progress-name">{course.name}</span><span>{courseProgressLabels[course.progressMetric]} <strong>{course.progress}%</strong></span></div>
        <ProgressBar value={course.progress} label={course.name} color={course.color}/>
      </Link>) : <Empty>Aún no hay cursos.</Empty>}</Card>
      <Card><SectionHead icon={Sparkles} title="Sugerencias de estudio"/><ul className="study-list">
        <li>Repasa el curso con menor avance.</li><li>Completa primero las tareas de prioridad alta.</li><li>Agenda sesiones de 30 minutos con descansos.</li>
      </ul><TextLink to="/asistente?accion=plan">Crear un plan de estudio</TextLink></Card>
    </div>
    <Card><SectionHead icon={Clock3} title="Sesiones de estudio"/>
      {data.studySessions.length ? [...data.studySessions].reverse().map(session => <div className="row grade-row" key={session.id}>
        <span><strong>{formatDate(session.date)}</strong><small>{session.minutes} min</small></span>
        <div className="actions"><button className="icon-button" aria-label={`Editar sesión del ${formatDate(session.date)}, ${session.minutes} minutos`} onClick={() => setStudy(session)}><Pencil size={16}/></button>
          <button className="icon-button danger" aria-label={`Eliminar sesión del ${formatDate(session.date)}, ${session.minutes} minutos`} onClick={() => setRemoving(session)}><Trash2 size={16}/></button></div>
      </div>) : <Empty>Aún no hay sesiones registradas.</Empty>}
    </Card>
    {study !== undefined && <StudyLog session={study || undefined} onClose={() => setStudy(undefined)}/>}
    {removing && <Modal title="Eliminar sesión de estudio" onClose={() => setRemoving(null)}>
      <p>¿Eliminar los {removing.minutes} minutos registrados el {formatDate(removing.date)}?</p>
      <div className="actions modal-actions"><button className="button secondary" onClick={() => setRemoving(null)}>Cancelar</button>
        <button className="button danger-button" disabled={pending} onClick={async () => { if (await deleteStudy(removing.id)) setRemoving(null); }}>Eliminar sesión</button></div>
    </Modal>}
  </div>;
}
