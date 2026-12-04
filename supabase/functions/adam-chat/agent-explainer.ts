import type { AcademicSnapshot } from './agent-data.ts';
import type { AcademicNeeds } from './agent-detector.ts';

export function explainAcademicNeeds(snapshot: AcademicSnapshot, needs: AcademicNeeds) {
  const relevant = needs.courses.filter(course => course.difficult || course.deadlines.length);
  const courses = (relevant.length ? relevant : needs.courses).slice(0, 5).map(course => {
    const outcome = course.outcome;
    const note = outcome?.promedioEvaluado == null ? 'sin notas registradas' :
      `${outcome.promedioEvaluado}/20 con ${outcome.pesoEvaluado} % evaluado, meta ${outcome.meta}/20. ${outcome.resumenMeta}`;
    return `• ${course.name} · ${note}${course.difficult ? ' Prioridad académica.' : ''}`;
  });
  return [
    courses.length ? 'Diagnóstico según tus datos académicos registrados' : 'Todavía no tienes cursos registrados para analizar.',
    ...courses,
    ...(needs.tasks.length || needs.exams.length ? [
      'Tareas pendientes y exámenes hasta los próximos siete días',
      ...needs.tasks.slice(0, 4).map(task => `• Tarea · ${task.title} · ${task.due}${task.due < snapshot.fechaLocal ? ' (vencida)' : ''}`),
      ...needs.exams.slice(0, 4).map(exam => `• Examen · ${exam.title} · ${exam.date} ${exam.time.slice(0, 5)}`),
    ] : []),
    snapshot.cursosOmitidosDelContexto ? `El diagnóstico se limita a ${needs.courses.length} cursos de la consulta.` : '',
  ].filter(Boolean).join('\n');
}
