import type { AcademicSnapshot } from './agent-data.ts';
import type { AcademicNeeds } from './agent-detector.ts';
import { record, rejectedDecision, type AgentModel } from './agent-inference.ts';

const guidance = {
  recovery: 'Practica con los errores de tus evaluaciones antes de subir la dificultad.',
  deadline: 'Empieza por preparar el contenido de la entrega o examen más próximo.',
  missing: 'Registra tus evaluaciones cuando estén disponibles para poder calcular el rendimiento.',
  reached: 'Repasa con ejercicios breves para mantener el progreso.',
  revise_goal: 'Revisa la viabilidad de la meta antes de organizar el repaso.',
} as const;
type Focus = keyof typeof guidance;
type ExplanationChoice = { course: number; focus: Focus };

const explainerInstruction = 'Eres el explicador de AdamIA. Prioriza el riesgo académico, la viabilidad de la meta y las fechas próximas. Devuelve un único objeto por alias de curso en items. Selecciona un solo focus de las opciones del curso y ordénalos por importancia. Usa JSON sin texto libre. Los cálculos y los datos provienen de Core.';
const explainerSchema = (options: Focus[][]) => ({
  type: 'object', required: ['items'], additionalProperties: false,
  properties: { items: { type: 'array', minItems: options.length, maxItems: options.length, items: {
    type: 'object', required: ['course', 'focus'], additionalProperties: false,
    properties: { course: { enum: options.map((_, index) => index + 1) }, focus: { enum: [...new Set(options.flat())] } },
  } } },
});

function explanationCourses(needs: AcademicNeeds) {
  const relevant = needs.courses.filter(course => course.difficult || course.deadlines.length || course.trend?.change);
  return (relevant.length ? relevant : needs.courses).slice(0, 5);
}

function allowedFocus(course: AcademicNeeds['courses'][number]): Focus[] {
  const focus: Focus[] = [];
  if (course.deadlines.length) focus.push('deadline');
  if (course.outcome?.promedioEvaluado == null) focus.push('missing');
  else if (course.difficult) {
    focus.push('recovery');
    if (!course.outcome.alcanzable) focus.push('revise_goal');
  } else focus.push('reached');
  return focus;
}

function parseExplanation(value: unknown, options: Focus[][]): ExplanationChoice[] | null {
  if (!record(value) || Object.keys(value).length !== 1 || !Array.isArray(value.items) || value.items.length !== options.length) return null;
  const choices: ExplanationChoice[] = [];
  const seen = new Set<number>();
  for (const entry of value.items as unknown[]) {
    if (!record(entry) || Object.keys(entry).length !== 2 || typeof entry.course !== 'number' || !Number.isInteger(entry.course)
      || seen.has(entry.course) || !options[entry.course - 1]?.some(focus => focus === entry.focus)) return null;
    seen.add(entry.course);
    choices.push({ course: entry.course, focus: entry.focus as Focus });
  }
  return choices;
}

export function explainAcademicNeeds(snapshot: AcademicSnapshot, needs: AcademicNeeds, choices?: ExplanationChoice[]) {
  const selected = explanationCourses(needs);
  const ordered = choices?.map(choice => ({ course: selected[choice.course - 1], focus: choice.focus }))
    ?? selected.map(course => ({ course, focus: undefined }));
  const courses = ordered.map(({ course, focus }) => {
    const outcome = course.outcome;
    const note = outcome?.promedioEvaluado == null ? 'sin notas registradas' :
      `${outcome.promedioEvaluado}/20 con ${outcome.pesoEvaluado} % evaluado, meta ${outcome.meta}/20. ${outcome.resumenMeta}`;
    const absences = course.attendance ? ` Faltas registradas: ${course.attendance.absences} de ${course.attendance.sessions} clases.` : '';
    const trend = course.trend ? ` Último registro: ${course.trend.latest}/20 frente a ${course.trend.before}/20 de promedio anterior.` : '';
    return `• ${course.name} · ${note}${trend}${absences}${course.difficult ? ' Prioridad académica.' : ''}${focus ? ` ${guidance[focus]}` : ''}`;
  });
  return [
    courses.length ? 'Diagnóstico según tus datos académicos registrados' : 'Todavía no tienes cursos registrados para analizar.',
    ...courses,
    ...(needs.tasks.length || needs.exams.length ? [
      'Tareas pendientes y exámenes hasta los próximos siete días',
      ...needs.tasks.slice(0, 4).map(task => `• Tarea · ${task.title} · ${task.due}${task.due < snapshot.fechaLocal ? ' (vencida)' : ''}`),
      ...needs.exams.slice(0, 4).map(exam => `• Examen · ${exam.title} · ${exam.date}${exam.time ? ` ${exam.time.slice(0, 5)}` : ''}`),
    ] : []),
    snapshot.cursosOmitidosDelContexto ? `El diagnóstico se limita a ${needs.courses.length} cursos de la consulta.` : '',
  ].filter(Boolean).join('\n');
}

export async function runExplainer(snapshot: AcademicSnapshot, needs: AcademicNeeds, model?: AgentModel) {
  const courses = explanationCourses(needs);
  if (!courses.length || !model) return { answer: explainAcademicNeeds(snapshot, needs), attempts: [], selected: false };
  const options = courses.map(allowedFocus);
  if (options.length === 1 && options[0].length === 1) {
    return { answer: explainAcademicNeeds(snapshot, needs, [{ course: 1, focus: options[0][0] }]), attempts: [], selected: false };
  }
  const decision = await model(explainerInstruction, { count: courses.length, courses: courses.map((course, index) => ({
    course: index + 1, risk: course.difficult, deadlines: course.deadlines.length, focus: options[index],
    ...(course.trend && { trend: Math.sign(course.trend.change) }),
  })) }, explainerSchema(options), value => Boolean(parseExplanation(value, options)));
  const selection = parseExplanation(decision.output, options);
  return { answer: explainAcademicNeeds(snapshot, needs, selection ?? undefined),
    attempts: selection ? decision.attempts : rejectedDecision(decision.attempts), selected: Boolean(selection) };
}
