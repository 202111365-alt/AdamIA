import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChartNoAxesCombined, Clock3, Pencil, Plus, Trash2 } from 'lucide-react';
import { Card, CountStrip, Empty, Modal, SectionHead, Title } from '../components';
import { dateKey, formatDate } from '../dates';
import { useData } from '../store';
import type { Course, Grade, StudySession } from '../types';
import { gradeSummary, projectedGrade, replaceEvaluation } from './calculations';

const decimal = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export default function Grades() {
  const { data, deleteGrade, pending } = useData();
  const [params, setParams] = useSearchParams();
  const course = data.courses.find(item => item.id === params.get('curso')) || data.courses[0];
  const [editor, setEditor] = useState<Grade | null | undefined>();
  const [removing, setRemoving] = useState<Grade | null>(null);
  const grades = data.grades.filter(item => item.courseId === course?.id);
  const summary = gradeSummary(grades, course?.passingGrade ?? data.profile.passingGrade);

  return <div className="flow">
    <Title title="Calificaciones" sub="Registra tus evaluaciones y simula el resultado final." action={course &&
      <button className="button" onClick={() => setEditor(null)}><Plus size={18}/> Nueva calificación</button>}/>
    {!course ? <Card><Empty>Agrega un curso para registrar sus calificaciones.</Empty><Link className="button" to="/cursos">Ir a mis cursos</Link></Card> : <>
      <div className="toolbar"><label className="inline-select" htmlFor="grades-course"><span>Curso</span>
        <select id="grades-course" value={course.id} onChange={event => setParams({ curso: event.target.value })}>
          {data.courses.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select></label></div>
      <CountStrip>
        <div className="count-item"><strong>{summary.average === null ? '—' : decimal.format(summary.average)}</strong><span>Promedio evaluado</span></div>
        <div className="count-item"><strong>{decimal.format(summary.weight)}%</strong><span>Peso evaluado</span></div>
        <div className="count-item"><strong>{decimal.format(summary.remaining)}%</strong><span>Peso pendiente</span></div>
      </CountStrip>
      <div className="split">
        <Card><SectionHead icon={ChartNoAxesCombined} title="Evaluaciones"/>
          {grades.length ? grades.map(grade => <div className="row grade-row" key={grade.id}>
            <span><strong>{grade.title}</strong><small>{formatDate(grade.assessedOn)} · {decimal.format(grade.weight)}%</small></span>
            <strong>{decimal.format(grade.score)}/20</strong>
            <div className="actions"><button className="icon-button" aria-label={`Editar calificación: ${grade.title}`} onClick={() => setEditor(grade)}><Pencil size={16}/></button>
              <button className="icon-button danger" aria-label={`Eliminar calificación: ${grade.title}`} onClick={() => setRemoving(grade)}><Trash2 size={16}/></button></div>
          </div>) : <Empty>Aún no hay evaluaciones registradas.</Empty>}
        </Card>
        <Simulator key={course.id} course={course} grades={grades}/>
      </div>
    </>}
    {editor !== undefined && course && <GradeEditor grade={editor} courseId={course.id} grades={grades} onClose={() => setEditor(undefined)}/>}
    {removing && <Modal title="Eliminar calificación" onClose={() => setRemoving(null)}>
      <p>¿Eliminar «{removing.title}»?</p><div className="actions modal-actions">
        <button className="button secondary" onClick={() => setRemoving(null)}>Cancelar</button>
        <button className="button danger-button" disabled={pending} onClick={async () => { if (await deleteGrade(removing.id)) setRemoving(null); }}>Eliminar calificación</button>
      </div>
    </Modal>}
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
    <SectionHead title="Simulador de aprobación" detail="Usa una meta y una proyección propias. Las simulaciones no se guardan como notas."/>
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
      <label>Sustituir evaluación en la simulación<select value={replaced?.id || ''} onChange={event => { setReplacementId(event.target.value); setReplacementScore(''); }}>
        <option value="">Mantener notas registradas</option>{grades.map(grade => <option key={grade.id} value={grade.id}>{grade.title} · {decimal.format(grade.weight)}%</option>)}
      </select></label>
      {replaced && <label>Nota de reemplazo sobre 20<input type="number" min="0" max="20" step=".01" value={replacementScore} onChange={event => setReplacementScore(event.target.value)}/></label>}
    </div>}
    <div className="simulation-result" aria-live="polite">
      {valid && (needed === null ? <p>{hasReplacement ? 'Nota final simulada' : 'Nota final registrada'}: <strong>{decimal.format(summary.final ?? 0)}/20</strong>.</p> : needed <= 0
        ? <p>Alcanzas la meta incluso con 0 en el peso pendiente.</p> : needed > 20
        ? <p>La meta supera lo que puedes alcanzar con el peso pendiente.</p>
        : <p>Necesitas al menos <strong>{decimal.format(Math.ceil((needed - 1e-9) * 100) / 100)}/20</strong> en el peso pendiente.</p>)}
      {projected !== null && summary.remaining > 0 && <p>Resultado simulado: <strong>{decimal.format(projected)}/20</strong>.</p>}
    </div>
  </Card>;
}

function GradeEditor({ grade, courseId, grades, onClose }: { grade: Grade | null; courseId: string; grades: Grade[]; onClose: () => void }) {
  const { saveGrade, pending } = useData();
  const [id] = useState(() => grade?.id || crypto.randomUUID());
  const [title, setTitle] = useState(grade?.title || '');
  const [score, setScore] = useState(grade ? String(grade.score) : '');
  const [weight, setWeight] = useState(grade ? String(grade.weight) : '');
  const [date, setDate] = useState(grade?.assessedOn || dateKey());
  const remaining = gradeSummary(grades.filter(item => item.id !== id), 0).remaining;
  return <Modal title={grade ? 'Editar calificación' : 'Nueva calificación'} onClose={onClose}>
    <form className="functional-form" onSubmit={async event => {
      event.preventDefault();
      if (title.trim() && await saveGrade({ id, courseId, title: title.trim(), score: Number(score), weight: Number(weight), assessedOn: date })) onClose();
    }}>
      <label>Evaluación<input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)}/></label>
      <div className="form-grid">
        <label>Nota sobre 20<input type="number" min="0" max="20" step=".01" required value={score} onChange={event => setScore(event.target.value)}/></label>
        <label>Peso %<input type="number" min=".01" max={remaining} step=".01" required value={weight} onChange={event => setWeight(event.target.value)}/></label>
      </div>
      <label>Fecha<input type="date" value={date} required onChange={event => setDate(event.target.value)}/></label>
      {remaining === 0 && <p className="notice">Ya se asignó todo el peso del curso. Ajusta una evaluación existente.</p>}
      <button className="button" disabled={pending || remaining === 0 || !title.trim()}>Guardar calificación</button>
    </form>
  </Modal>;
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
