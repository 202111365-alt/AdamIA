import { gradeSummary } from './calculations.ts';
import type { AppData } from '../types';

const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const phrase = (value: string) => normalize(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const decimal = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const dateLabel = (date: string) => new Intl.DateTimeFormat('es-PE', {
  day: 'numeric', month: 'long', timeZone: 'UTC',
}).format(new Date(`${date}T00:00:00Z`));
const limaDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());

export function studentDataAnswer(data: AppData, question: string, selectedCourseId?: string, today = limaDay()) {
  const text = normalize(question.trim()).replace(/^[¿¡]+/, '');
  if (/^(?:explica(?:me)?|ensena(?:me)?|como se|que es|resuelve|crea|agrega|guarda|edita|elimina|cambia|registra)\b/.test(text)) return null;

  const tasks = /\b(?:prioriz\w* (?:mis )?tareas|tareas pendientes|mis proximas tareas|que tareas (?:tengo|entrego)|que (?:tarea|entrega) (?:va|hago) primero)\b/.test(text);
  const exams = /\b(?:proximos? examen(?:es)?|que examenes tengo|cuando (?:es|son) (?:mi|mis) examen\w*)\b/.test(text);
  const goal = /\b(?:que nota (?:minima )?necesito|cuanto necesito|nota minima para (?:llegar|aprobar|alcanzar))\b/.test(text);
  const grades = /\b(?:mi (?:nota actual|promedio)|mis (?:notas|calificaciones)|cual es mi nota|nota actual del curso)\b/.test(text);
  if (!tasks && !exams && !goal && !grades) return null;

  const selected = data.courses.find(course => course.id === selectedCourseId);
  const query = ` ${phrase(text)} `;
  const mentioned = data.courses.filter(course => query.includes(` ${phrase(course.name)} `));
  const named = mentioned.filter(course => !mentioned.some(other => other.id !== course.id
    && phrase(other.name).length > phrase(course.name).length && ` ${phrase(other.name)} `.includes(` ${phrase(course.name)} `)));
  if (selected && named.some(course => course.id !== selected.id)) {
    return `El contexto actual es ${selected.name}. Abre el asistente desde el otro curso para consultar sus datos.`;
  }
  if (!named.length && /\b(?:del curso|en el curso|de la asignatura)\s+\S/.test(text)) {
    return 'No encontré ese curso en tu cuenta. Usa el nombre tal como aparece en Mis cursos o abre el asistente desde su ficha.';
  }
  const courses = selected ? [selected] : named.length ? named : data.courses;
  const scope = selected || named.length ? new Set(courses.map(course => course.id)) : null;
  const courseLabel = (id?: string) => data.courses.find(course => course.id === id)?.name;
  const items: string[] = [];

  if (tasks) {
    const priority = { Alta: 0, Media: 1, Baja: 2 };
    const pending = data.tasks.filter(task => task.status !== 'Completada' && (!scope || scope.has(task.courseId)))
      .sort((a, b) => a.due.localeCompare(b.due) || priority[a.priority] - priority[b.priority]);
    items.push(pending.length ? [
      `Empieza por ${pending[0].title}. ${pending[0].due < today ? 'Su fecha de entrega ya pasó.' : `Se entrega el ${dateLabel(pending[0].due)}.`}`,
      ...pending.slice(0, 5).map((task, index) => `${index + 1}. ${task.title}${courseLabel(task.courseId) ? ` · ${courseLabel(task.courseId)}` : ''} · ${dateLabel(task.due)}${task.due < today ? ' (vencida)' : ''} · prioridad ${task.priority.toLowerCase()}.`),
      pending.length > 5 ? `Mostrando 5 de ${pending.length} tareas pendientes.` : '',
    ].filter(Boolean).join('\n') : 'No tienes tareas pendientes en el contexto seleccionado.');
  }
  if (exams) {
    const upcoming = data.events.filter(event => event.type === 'Examen' && event.date >= today && (!scope || Boolean(event.courseId && scope.has(event.courseId))))
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    items.push(upcoming.length ? [
      'Próximos exámenes registrados',
      ...upcoming.slice(0, 5).map(event => `• ${event.title} · ${dateLabel(event.date)} a las ${event.time}.`),
      upcoming.length > 5 ? `Mostrando 5 de ${upcoming.length} exámenes.` : '',
    ].filter(Boolean).join('\n') : 'No tienes próximos exámenes registrados en el contexto seleccionado.');
  }
  if (grades || goal) {
    const requestedGoal = /\b(?:para (?:llegar(?: a)?|alcanzar|sacar)|meta(?: de)?)\s+(\d+(?:[.,]\d+)?)\b/.exec(text);
    const target = requestedGoal ? Number(requestedGoal[1].replace(',', '.')) : undefined;
    if (target !== undefined && target > 20) return 'Indica una meta entre 0 y 20.';
    const result = courses.slice(0, 8).map(course => {
      const courseGrades = data.grades.filter(grade => grade.courseId === course.id);
      const courseGoal = target ?? course.passingGrade ?? data.profile.passingGrade;
      const summary = gradeSummary(courseGrades, courseGoal);
      const intro = `${course.name}: ${summary.average === null ? 'tu docente aún no registra una nota' : `${decimal.format(summary.average)}/20 de nota actual`}.`;
      if (!goal) return intro;
      if (summary.average === null || summary.needed === null) return `${intro} Para calcular cuánto necesitas para ${courseGoal}/20 hacen falta evaluaciones con sus pesos y una parte pendiente.`;
      const minimum = Math.max(0, Math.ceil((summary.needed - 1e-9) * 100) / 100);
      const detail = minimum > 20 ? 'La meta supera lo que puedes alcanzar con el peso pendiente.'
        : `Necesitas ${decimal.format(minimum)}/20 de promedio en el ${decimal.format(summary.remaining)} % pendiente para llegar a ${decimal.format(courseGoal)}/20.`;
      return `${intro} ${detail}`;
    });
    items.push(result.length ? result.join('\n') : 'Aún no tienes cursos asignados para consultar sus notas.');
  }
  return items.join('\n\n');
}
