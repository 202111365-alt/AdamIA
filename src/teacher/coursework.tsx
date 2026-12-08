import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Card, ConfirmRemoval, Empty, Modal, SectionHead } from '../components';
import { dateKey, formatDate } from '../dates';
import { gradeTrend } from '../academic/calculations';
import { postLabels, type ClassPost, type PostKind, type PublicationDraft } from '../academic/shared-coursework';
import { studentHref, type StudentRecord } from './domain';
import { addAssessment, deletePublication, enrollStudent, loadClasswork, loadClassAssessments,
  savePublication, saveScore, shareRecommendation, type Classwork, type TeachingClass } from './coursework-repository';

type Change = (operation: () => Promise<unknown>, message: string, reloadPortal?: boolean) => Promise<boolean>;
const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const formatScore = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export function StudentAssessmentHistory({ classId, recordId, pending = false, onSaveScore, onRemoveScore }: {
  classId: string; recordId: string; pending?: boolean;
  onSaveScore?: (assessmentId: string, recordId: string, score: number) => Promise<boolean>;
  onRemoveScore?: (assessmentId: string, recordId: string, expectedScore: number) => Promise<boolean>;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadClassAssessments>> | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [editingAssessment, setEditingAssessment] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ id: string; title: string; score: number } | null>(null);
  useEffect(() => {
    let active = true;
    void loadClassAssessments(classId, recordId).then(result => { if (active) setData(result); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [classId, recordId, revision]);

  async function submitScore(event: FormEvent<HTMLFormElement>, assessmentId: string) {
    event.preventDefault();
    if (!onSaveScore) return;
    const fields = new FormData(event.currentTarget);
    const score = Number(fields.get('score'));
    if (await onSaveScore(assessmentId, recordId, score)) {
      setEditingAssessment(null);
      setRevision(value => value + 1);
    }
  }

  const scores = new Map(data?.scores.map(row => [row.assessment_id, row.score]));
  const trend = gradeTrend((data?.assessments ?? []).flatMap(assessment => {
    const score = scores.get(assessment.id);
    return score === undefined ? [] : [{ score: Number(score), weight: Number(assessment.weight), assessedOn: assessment.assessed_on }];
  }));
  return <Card>
    <SectionHead title="Historial de evaluaciones"/>
    {onSaveScore && <p className="teacher-subtitle">Puedes cambiar cada calificación desde aquí. El promedio se actualiza automáticamente.</p>}
    {error ? <p role="alert">No se pudo consultar el historial de evaluaciones.</p>
      : !data ? <p role="status">Cargando evaluaciones…</p>
      : !data.assessments.length ? <Empty>El curso aún no tiene evaluaciones.</Empty>
      : <>
        {trend && <p>Promedio anterior {formatScore.format(trend.before)}/20 · Último registro {formatScore.format(trend.latest)}/20</p>}
        <table className="grade-list">
          <thead><tr><th scope="col">Evaluación</th><th scope="col">Nota</th><th scope="col">Peso</th>{onSaveScore && <th scope="col">Acción</th>}</tr></thead>
          <tbody>{data.assessments.map(assessment => {
            const score = scores.get(assessment.id);
            const editing = editingAssessment === assessment.id;
            return <Fragment key={assessment.id}>
              <tr>
                <th scope="row">{assessment.title}<small>{formatDate(assessment.assessed_on)}</small></th>
                <td>{score === undefined ? 'Pendiente' : `${formatScore.format(score)}/20`}</td>
                <td>{formatScore.format(assessment.weight)} %</td>
                {onSaveScore && <td><div className="actions"><button type="button" className="text-link" disabled={pending}
                  aria-label={`${score === undefined ? 'Registrar' : 'Cambiar'} nota de ${assessment.title}`} onClick={() => setEditingAssessment(editing ? null : assessment.id)}>
                  {editing ? 'Cancelar' : score === undefined ? 'Registrar nota' : 'Cambiar nota'}
                </button>{onRemoveScore && score !== undefined && !editing && <button type="button" className="text-link" disabled={pending}
                  aria-label={`Quitar nota de ${assessment.title}`} onClick={() => setRemoving({ id: assessment.id, title: assessment.title, score: Number(score) })}>
                  Quitar nota
                </button>}</div></td>}
              </tr>
              {editing && <tr><td colSpan={onSaveScore ? 4 : 3}>
                <form className="teacher-grade-editor" onSubmit={event => void submitScore(event, assessment.id)}>
                  <label htmlFor={`teacher-score-${assessment.id}`}>Nueva nota (0–20)
                    <input id={`teacher-score-${assessment.id}`} name="score" type="number" required min="0" max="20" step="0.01"
                      defaultValue={score ?? ''} disabled={pending}/>
                  </label>
                  <button className="button" disabled={pending}>Guardar nota</button>
                  <button type="button" className="button secondary" disabled={pending} onClick={() => setEditingAssessment(null)}>Cancelar</button>
                </form>
              </td></tr>}
            </Fragment>;
          })}</tbody>
        </table>
      </>}
    {removing && onRemoveScore && <ConfirmRemoval title="Quitar calificación" onClose={() => setRemoving(null)} pending={pending}
      onRemove={async () => {
        if (await onRemoveScore(removing.id, recordId, removing.score)) {
          setEditingAssessment(null);
          setRevision(value => value + 1);
        }
        setRemoving(null);
      }}><p>La nota de «{removing.title}» se quitará y la evaluación volverá a estar pendiente.</p></ConfirmRemoval>}
  </Card>;
}

function saveError(reason: unknown) {
  const issue = reason as { code?: string; message?: string } | undefined;
  if (issue?.message?.includes('ADAM_PESO_MAXIMO')) return 'El peso total de las evaluaciones no puede superar el 100 %.';
  if (issue?.code === '23505') return 'Ya existe un registro con ese nombre o correo en este curso.';
  if (issue?.code === '42501' || issue?.code === 'PGRST116') return 'El registro no está disponible para tu cuenta.';
  if (issue?.code === '22023') return issue.message || 'Revisa los datos ingresados.';
  return 'No se pudo guardar el cambio. Revisa los datos y la conexión.';
}

export function CourseActivities({ course, root, records, refresh }: { course: TeachingClass; root: string; records: StudentRecord[]; refresh: () => Promise<void> }) {
  const [data, setData] = useState<Classwork | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ClassPost | null | undefined>();
  const [removing, setRemoving] = useState<ClassPost | null>(null);

  useEffect(() => {
    let active = true;
    void loadClasswork(course.id).then(result => { if (active) setData(result); })
      .catch(() => { if (active) setError('No se pudo consultar este curso.'); });
    return () => { active = false; };
  }, [course.id]);

  const change: Change = async (operation, message, reloadPortal) => {
    if (pending) return false;
    setPending(true); setError(''); setNotice('');
    let saved = false;
    try {
      await operation();
      saved = true;
      const [result] = await Promise.all([loadClasswork(course.id), reloadPortal && refresh()]);
      setData(result);
      setNotice(message);
    } catch (reason) { setError(saved ? 'El cambio se guardó. Recarga para consultar los datos actualizados.' : saveError(reason)); }
    finally { setPending(false); }
    return saved;
  };

  if (!data) return error ? <p className="notice" role="alert">{error}</p> : <p role="status">Cargando actividades y evaluaciones…</p>;
  return <>
    {error && <p className="notice" role="alert">{error}</p>}
    {notice && <p className="teacher-success" role="status">{notice}</p>}
    <Card className="course-posts">
      <SectionHead title="Publicaciones del curso"/>
      <button className="button" disabled={pending} onClick={() => setEditing(null)}>Nueva publicación</button>
      {editing !== undefined && <PublicationForm key={editing?.id ?? 'new'} post={editing} pending={pending} onCancel={() => setEditing(undefined)}
        onSubmit={async values => {
          if (await change(() => savePublication(course.id, values, editing?.id), editing ? 'Publicación actualizada.' : 'Publicación creada.')) setEditing(undefined);
        }}/>}
      {data.posts.length ? data.posts.map(post => <article className="row" key={post.id}>
        <div><strong>{post.title}</strong><small>{postLabels[post.kind]}{post.due_on && ` · ${formatDate(post.due_on)}`}</small></div>
        <div className="actions"><button className="button secondary" disabled={pending} aria-label={`Editar ${post.title}`} onClick={() => setEditing(post)}>Editar</button>
          <button className="button secondary" disabled={pending} aria-label={`Eliminar ${post.title}`} onClick={() => setRemoving(post)}>Eliminar</button></div>
      </article>) : <Empty>Aún no hay publicaciones.</Empty>}
    </Card>
    <AssessmentEditor {...{ course, data, records, change, pending }}/>
    <Card>
      <SectionHead title={`Matrícula · ${records.length}`} detail="Abre la ficha del estudiante para registrar asistencia y seguimiento."/>
      <details><summary>Matricular estudiante</summary>
        <form className="functional-form" onSubmit={async event => {
          event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
          if (await change(() => enrollStudent(course, text(fields, 'name'), text(fields, 'email').toLowerCase()), 'Matrícula registrada.', true)) form.reset();
        }}>
          <label>Nombre del estudiante<input name="name" required maxLength={120}/></label>
          <label>Correo del estudiante<input name="email" type="email" required maxLength={254}/></label>
          <button className="button" disabled={pending}>Matricular</button>
        </form>
      </details>
      <ul className="course-enrollments">{records.map(record => <li key={record.id}>
        <Link className="text-link" to={studentHref(root, record)}>{record.name}</Link>
        <span>{record.grade === null ? 'Sin nota' : `${Number(record.grade)}/20`}</span>
      </li>)}</ul>
    </Card>
    {records.length > 0 && <Card>
      <SectionHead title="Recomendación privada" detail="Visible para el estudiante seleccionado."/>
      <form className="functional-form" onSubmit={async event => {
        event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
        if (await change(() => shareRecommendation(text(fields, 'record'), text(fields, 'advice')), 'Recomendación compartida.')) form.reset();
      }}>
        <label>Destinatario<select name="record" required><option value="">Selecciona un estudiante</option>{records.map(record => <option value={record.id} key={record.id}>{record.name}</option>)}</select></label>
        <label>Recomendación<textarea name="advice" required maxLength={2000}/></label>
        <button className="button" disabled={pending}>Compartir recomendación</button>
      </form>
    </Card>}
    {removing && <Modal title="Eliminar publicación" onClose={() => setRemoving(null)}>
      <p>«{removing.title}» dejará de aparecer para los estudiantes del curso.</p>
      <div className="actions modal-actions"><button className="button secondary" onClick={() => setRemoving(null)}>Cancelar</button>
        <button className="button danger-button" disabled={pending} onClick={async () => {
          if (await change(() => deletePublication(course.id, removing.id), 'Publicación eliminada.')) setRemoving(null);
        }}>Eliminar publicación</button></div>
    </Modal>}
  </>;
}

function PublicationForm({ post, pending, onCancel, onSubmit }: { post: ClassPost | null; pending: boolean;
  onCancel: () => void; onSubmit: (values: PublicationDraft) => Promise<void> }) {
  const [kind, setKind] = useState<PostKind>(post?.kind ?? 'task');
  return <form className="functional-form" onSubmit={event => {
    event.preventDefault(); const fields = new FormData(event.currentTarget);
    void onSubmit({ kind, title: text(fields, 'title'), description: text(fields, 'description'),
      due_on: text(fields, 'due') || null, starts_at: text(fields, 'time') || null, url: text(fields, 'url') || null });
  }}>
    <label>Tipo de publicación<select value={kind} onChange={event => setKind(event.target.value as PostKind)}>
      {Object.entries(postLabels).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
    </select></label>
    <label>Título de publicación<input name="title" required maxLength={200} defaultValue={post?.title}/></label>
    <label>Descripción<textarea name="description" required maxLength={4000} defaultValue={post?.description}/></label>
    {(kind === 'task' || kind === 'exam') && <label>{kind === 'task' ? 'Fecha de entrega' : 'Fecha de examen'}
      <input name="due" type="date" required defaultValue={post?.due_on ?? dateKey()}/></label>}
    {kind === 'exam' && <label>Hora del examen<input name="time" type="time" required defaultValue={post?.starts_at?.slice(0, 5) ?? '09:00'}/></label>}
    {kind === 'material' && <label>Enlace al material<input name="url" type="url" maxLength={2048} defaultValue={post?.url ?? ''}/></label>}
    <div className="actions"><button className="button" disabled={pending}>{post ? 'Guardar publicación' : 'Publicar'}</button>
      <button type="button" className="button secondary" onClick={onCancel}>Cancelar</button></div>
  </form>;
}

function AssessmentEditor({ course, data, records, change, pending }: {
  course: TeachingClass; data: Classwork; records: StudentRecord[]; change: Change; pending: boolean;
}) {
  const [recordId, setRecord] = useState('');
  const [assessmentId, setAssessment] = useState('');
  const score = data.scores.find(item => item.record_id === recordId && item.assessment_id === assessmentId)?.score;
  return <Card>
    <SectionHead title="Evaluaciones y notas" detail={`Peso configurado ${data.assessments.reduce((total, item) => total + Math.round(Number(item.weight) * 100), 0) / 100} %`}/>
    <details><summary>Nueva evaluación</summary>
      <form className="functional-form" onSubmit={async event => {
        event.preventDefault(); const form = event.currentTarget; const fields = new FormData(form);
        const saved = await change(() => addAssessment(course.id, { title: text(fields, 'title'), weight: Number(fields.get('weight')),
          assessed_on: text(fields, 'date') }), 'Evaluación registrada.');
        if (saved) form.reset();
      }}>
        <label>Nombre de la evaluación<input name="title" required maxLength={200}/></label>
        <label>Ponderación (%)<input name="weight" type="number" required min="0.01" max="100" step="0.01"/></label>
        <label>Fecha de evaluación<input name="date" type="date" required defaultValue={dateKey()}/></label>
        <button className="button" disabled={pending}>Crear evaluación</button>
      </form>
    </details>
    {data.assessments.length > 0 && records.length > 0 && <form className="functional-form" onSubmit={event => {
      event.preventDefault(); const fields = new FormData(event.currentTarget);
      void change(() => saveScore(assessmentId, recordId, Number(fields.get('score'))), 'Calificación guardada.', true);
    }}>
      <label>Alumno a calificar<select value={recordId} required onChange={event => setRecord(event.target.value)}>
        <option value="">Selecciona un estudiante</option>{records.map(record => <option value={record.id} key={record.id}>{record.name}</option>)}
      </select></label>
      <label>Evaluación<select aria-label="Evaluación" value={assessmentId} required onChange={event => setAssessment(event.target.value)}>
        <option value="">Selecciona una evaluación</option>{data.assessments.map(item => <option value={item.id} key={item.id}>{item.title} · {item.weight} %</option>)}
      </select></label>
      <label>Nota sobre 20<input key={`${recordId}-${assessmentId}-${score}`} name="score" type="number" required min="0" max="20" step="0.01" defaultValue={score ?? ''}/></label>
      <button className="button" disabled={pending || !recordId || !assessmentId}>Guardar calificación</button>
    </form>}
  </Card>;
}
