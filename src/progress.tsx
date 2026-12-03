import { Link } from 'react-router-dom';
import { useState } from 'react';
import { BookOpen, ChartNoAxesCombined, Clock3, Sparkles } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CountStrip, Empty, ProgressBar, SectionHead, TextLink, Title } from './components';
import { useData } from './store';
import { finiteAverage } from './academic/calculations';
import { StudyLog } from './academic/grades';

export default function Progress() {
  const { data } = useData();
  const [study, setStudy] = useState(false);
  const done = data.tasks.filter(task => task.status === 'Completada').length;
  const average = finiteAverage(data.courses.map(course => course.grade))?.toFixed(1) ?? '—';
  return <div className="flow">
    <Title title="Mi progreso" sub="Consulta tus calificaciones, hábitos de estudio y avance por curso." action={
      <div className="actions"><Link className="button secondary" to="/notas">Calificaciones</Link>
        <button className="button" onClick={() => setStudy(true)}><Clock3 size={17}/> Registrar estudio</button></div>}/>
    <CountStrip><div className="count-item"><strong>{average}<small> / 20</small></strong><span>Promedio actual</span></div>
      <div className="count-item"><strong>{done}<small> / {data.tasks.length}</small></strong><span>Tareas completadas</span></div>
      <div className="count-item"><strong>{data.studyHours}<small> h</small></strong><span>Horas de estudio</span></div></CountStrip>
    <Card><SectionHead icon={ChartNoAxesCombined} title="Rendimiento académico" detail="Promedio ponderado de las evaluaciones registradas por fecha"/>
      {data.gradeHistory.length ? <div className="grade-chart"><ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 300 }}>
        <LineChart data={data.gradeHistory} margin={{ top: 12, right: 20, bottom: 4, left: 0 }} accessibilityLayer>
          <CartesianGrid stroke="var(--border)" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickMargin={12}/>
          <YAxis domain={[0, 20]} ticks={[0, 5, 10, 15, 20]} tick={{ fill: 'var(--muted)', fontSize: 12 }} width={34} axisLine={false} tickLine={false}/>
          <Tooltip contentStyle={{ background: 'var(--surface-raised)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 10 }} itemStyle={{ color: 'var(--accent-text)' }}/>
          <Line type="monotone" dataKey="value" name="Calificación" stroke="var(--accent-text)" strokeWidth={2.5} dot={{ r: 4, fill: 'var(--surface)' }} isAnimationActive={false}/>
        </LineChart>
      </ResponsiveContainer></div> : <Empty>Aún no hay calificaciones registradas.</Empty>}
    </Card>
    <div className="split">
      <Card><SectionHead icon={BookOpen} title="Avance por curso"/>{data.courses.length ? data.courses.map(course => <div className="course-progress" key={course.id}>
        <div><Link to={`/cursos/${course.id}`}>{course.name}</Link><strong>{course.progress}%</strong></div><ProgressBar value={course.progress} label={course.name}/>
      </div>) : <Empty>Aún no hay cursos.</Empty>}</Card>
      <Card><SectionHead icon={Sparkles} title="Sugerencias de estudio"/><ul className="study-list">
        <li>Repasa el curso con menor avance.</li><li>Completa primero las tareas de prioridad alta.</li><li>Agenda sesiones de 30 minutos con descansos.</li>
      </ul><TextLink to="/asistente?accion=plan">Crear un plan de estudio</TextLink></Card>
    </div>
    {study && <StudyLog onClose={() => setStudy(false)}/>}
  </div>;
}
