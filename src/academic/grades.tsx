import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock3 } from 'lucide-react';
import { Card, Empty, Modal, SectionHead, Title } from '../components';
import { dateKey, formatDate } from '../dates';
import { useData } from '../store';
import type { Course, Grade, StudySession } from '../types';
import { gradeSummary, projectedGrade, replaceEvaluation } from './calculations';

const decimal = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export default function Grades() {
  const { data } = useData();
  const [params, setParams] = useSearchParams();
  const course = data.courses.find(item => item.id === params.get('curso')) || data.courses[0];
  const grades = data.grades.filter(item => item.courseId === course?.id);
  const assessments = (data.assessments ?? []).filter(item => item.academic_class_id === course?.academicClassId);
  const pending = assessments.filter(assessment => !grades.some(grade => grade.assessmentId === assessment.id));
  const goal = course?.passingGrade ?? data.profile.passingGrade;
  const result = gradeSummary(grades, goal);
  const required = result.needed === null ? null : Math.ceil(Math.max(0, result.needed - 1e-9) * 100) / 100;
  const status = result.average === null ? 'Sin notas registradas' : result.final !== null
    ? result.final >= goal ? 'Meta alcanzada' : 'Meta sin alcanzar'
    : required === 0 ? 'Meta asegurada' : result.average < goal ? 'En riesgo' : 'En curso';

  return <div className="flow">
    <Title title="Calificaciones" sub="Consulta las notas registradas por tus docentes."/>
    {!course ? <Card><Empty>Aún no tienes cursos asignados.</Empty><Link className="button" to="/cursos">Ir a mis cursos</Link></Card> : <>
      <div className="toolbar"><label className="inline-select" htmlFor="grades-course"><span>Curso</span>
        <select id="grades-course" value={course.id} onChange={event => setParams({ curso: event.target.value })}>
          {data.courses.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label></div>
      <Card>
        <SectionHead title="Evaluaciones del curso"/>
        <dl className="grade-overview">
          <div><dt>Promedio acumulado</dt><dd>{result.average === null ? '—' : `${decimal.format(result.average)}/20`}</dd></div>
          <div><dt>Peso evaluado</dt><dd>{decimal.format(100 - result.remaining)} %</dd></div>
          <div><dt>Nota necesaria para {decimal.format(goal)}/20</dt><dd>{required === null ? 'Curso evaluado' : required > 20 ? 'Meta fuera de alcance' : `${decimal.format(required)}/20`}</dd></div>
          <div><dt>Estado académico</dt><dd>{status}</dd></div>
        </dl>
        {grades.length || pending.length ? <table className="grade-list">
          <thead><tr><th scope="col">Evaluación</th><th scope="col">Nota</th><th scope="col">Peso</th></tr></thead>
          <tbody>
            {grades.map(grade => <tr key={grade.id}><th scope="row">{grade.title}<small>{formatDate(grade.assessedOn)}</small></th>
              <td>{decimal.format(grade.score)}/20</td><td>{decimal.format(grade.weight)} %</td></tr>)}
            {pending.map(assessment => <tr key={assessment.id}><th scope="row">{assessment.title}<small>{formatDate(assessment.assessed_on)}</small></th>
              <td>Pendiente</td><td>{decimal.format(assessment.weight)} %</td></tr>)}
          </tbody>
        </table> : <Empty>Tu docente aún no registra una evaluación.</Empty>}
      </Card>
      <details className="grade-simulator">
        <summary>Simulador de aprobación</summary>
        <Simulator key={course.id} course={course} grades={grades}/>
      </details>
    </>}
  </div>;
}

function Simulator({ course, grades }: { course: Course; grades: Grade[] }) {
  const { data, updateProfile, saveCourseGoal, pending } = useData();
  const savedGoal = course.passingGrade ?? data.profile.passingGrade;
  const [editedGoal, setGoal] = useState<string | null>(null);
  const goal = editedGoal ?? String(savedGoal);
  const [estimate, setEstimate] = useState('14');
  const [replacementId, setReplacementId] = useState('');
  const [replacementScore, setReplacementScore] = useState('');
  const replaced = grades.find(item => item.id === replacementId);
  const hasReplacement = Boolean(replaced && replacementScore !== '' && Number(replacementScore) >= 0 && Number(replacementScore) <= 20);
  const scenario = hasReplacement ? replaceEvaluation(grades, replacementId, Number(replacementScore)) : grades;
  const target = Number(goal);
  const valid = goal !== '' && target >= 0 && target <= 20;
  const summary = gradeSummary(scenario, valid ? target : 0);
  const projected = valid && estimate !== '' && Number(estimate) >= 0 && Number(estimate) <= 20
    ? projectedGrade(scenario, Number(estimate)) : null;
  const needed = summary.needed;
  return <Card>
    <p className="muted">Prueba una meta y una proyección sin cambiar tus notas oficiales.</p>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (!valid) return;
      const saved = course.passingGrade === undefined ? await updateProfile({ passingGrade: target }) : await saveCourseGoal(course.id, target);
      if (saved) setGoal(null);
    }}>
      <label>Meta sobre 20<input type="number" min="0" max="20" step=".01" value={goal} required onChange={event => setGoal(event.target.value)}/></label>
      {summary.remaining > 0 && <label>Nota estimada en el peso pendiente<input type="number" min="0" max="20" step=".01" value={estimate} onChange={event => setEstimate(event.target.value)}/></label>}
      <div className="actions">
        <button className="button secondary" disabled={pending || !valid || target === savedGoal}>Guardar meta</button>
        {typeof course.passingGrade === 'number' && <button type="button" className="button secondary" disabled={pending} onClick={async () => {
          if (await saveCourseGoal(course.id, null)) setGoal(null);
        }}>Usar meta general</button>}
      </div>
    </form>
    {grades.length > 0 && <div className="functional-form">
      <label>Sustituir nota en la simulación<select value={replaced?.id || ''} onChange={event => { setReplacementId(event.target.value); setReplacementScore(''); }}>
        <option value="">Mantener notas registradas</option>{grades.map(grade => <option key={grade.id} value={grade.id}>{grade.title}</option>)}
      </select></label>
      {replaced && <label>Nota de reemplazo sobre 20<input type="number" min="0" max="20" step=".01" value={replacementScore} onChange={event => setReplacementScore(event.target.value)}/></label>}
    </div>}
    <div className="simulation-result" aria-live="polite">
      {valid && (needed === null ? <p>{hasReplacement ? 'Nota simulada' : 'Nota actual registrada'}: <strong>{decimal.format(summary.final ?? 0)}/20</strong>.</p> : needed <= 0
        ? <p>Alcanzas la meta incluso con 0 en el peso pendiente.</p> : needed > 20
        ? <p>La meta supera lo que puedes alcanzar con el peso pendiente.</p>
        : <p>Necesitas al menos <strong>{decimal.format(Math.ceil((needed - 1e-9) * 100) / 100)}/20</strong> en el peso pendiente.</p>)}
      {projected !== null && summary.remaining > 0 && <p>Resultado simulado: <strong>{decimal.format(projected)}/20</strong>.</p>}
    </div>
  </Card>;
}

export function StudyLog({ session, onClose }: { session?: StudySession; onClose: () => void }) {
  const { saveStudy, pending } = useData();
  const [id] = useState(() => session?.id || crypto.randomUUID());
  const [date, setDate] = useState(session?.date || dateKey());
  const [minutes, setMinutes] = useState(session ? String(session.minutes) : '');
  return <Modal title={session ? 'Editar sesión de estudio' : 'Registrar tiempo de estudio'} onClose={onClose}>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (await saveStudy({ id, date, minutes: Number(minutes) })) onClose();
    }}>
      <label>Fecha<input type="date" required value={date} max={dateKey()} onChange={event => setDate(event.target.value)}/></label>
      <label>Minutos<input type="number" required min="1" max="1440" step="1" value={minutes} onChange={event => setMinutes(event.target.value)}/></label>
      <button className="button" disabled={pending}><Clock3 size={17}/> Guardar sesión</button>
    </form>
  </Modal>;
}
