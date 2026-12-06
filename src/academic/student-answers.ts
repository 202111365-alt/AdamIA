import { gradeSummary } from './calculations.ts';
import type { AppData } from '../types';

const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const phrase = (value: string) => normalize(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const decimal = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const dateLabel = (date: string) => new Intl.DateTimeFormat('es-PE', {
  day: 'numeric', month: 'long', timeZone: 'UTC',
}).format(new Date(`${date}T00:00:00Z`));
const limaDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());

const gradeTopic = /\b(?:mi (?:nota|promedio)|mis (?:notas|calificaciones)|que (?:notas|calificaciones) tengo|nota actual|que nota (?:minima )?necesito|curso (?:estoy|voy) (?:peor|mejor))\b/;
const lowestCourse = /\b(?:(?:en )?(?:que curso|cual)(?: curso)? (?:estoy|voy|me va) peor|(?:peor|menor|mas baja) nota|nota mas baja|(?:que curso|cual) (?:deberia|debo|necesito) (?:estudiar|reforzar|priorizar|enfocarme)|(?:prioriz\w*|reforz\w*) (?:mis )?cursos)\b/;
const highestCourse = /\b(?:(?:en )?(?:que curso|cual)(?: curso)? (?:estoy|voy|me va) mejor|(?:mejor|mayor|mas alta) nota|nota mas alta)\b/;
const strugglingCourseQuery = /\b(?:(?:en )?(?:que|cuales?) (?:cursos?|materias|asignaturas) (?:estoy|voy|me va|me esta yendo) (?:mal|peor|desaprobando)|(?:estoy|voy) mal en (?:mis )?(?:cursos?|materias?|asignaturas?)|(?:cursos?|materias?|asignaturas?) con (?:bajo|baja|mal) (?:rendimiento|promedio)|(?:cursos?|materias?|asignaturas?) con notas? bajas?)\b/;
const courseList = /\b(?:que (?:cursos?|materias|asignaturas) (?:llevo|estoy llevando|tengo|curso|me asignaron|estoy cursando)|(?:lista(?:me)?|muestra(?:me)?|cuales son|dime) (?:la lista de )?mis (?:cursos|materias|asignaturas)|^(?:mis cursos|mis materias)$)\b/;

export function studentDataAnswer(data: AppData, question: string, selectedCourseId?: string, today = limaDay(), previousQuestion = '') {
  const text = normalize(question.trim()).replace(/^[¿¡]+/, '');
  if (/^(?:explica(?:me)?|ensena(?:me)?|como se|que es|resuelve|crea|agrega|guarda|edita|elimina|cambia|registra)\b/.test(text)) return null;

  const tasks = /\b(?:prioriz\w* (?:mis )?tareas|tareas pendientes|mis proximas tareas|que tareas (?:tengo|entrego)|que (?:tarea|entrega) (?:va|hago) primero)\b/.test(text);
  const exams = /\b(?:proximos? examen(?:es)?|que examenes tengo|cuando (?:es|son) (?:mi|mis) examen\w*)\b/.test(text);
  const previous = normalize(previousQuestion);
  const previousGradeTopic = gradeTopic.test(previous) || lowestCourse.test(previous) || highestCourse.test(previous) || strugglingCourseQuery.test(previous);
  const advice = /\b(?:que (?:me )?recomiendas|que (?:hago|puedo hacer)|como (?:puedo )?(?:mejorar|mejoro|subir|subo)|dame (?:consejos|un plan))\b/.test(text)
    && (previousGradeTopic || gradeTopic.test(text) || strugglingCourseQuery.test(text));
  const strugglingCourses = strugglingCourseQuery.test(text);
  const compareLow = lowestCourse.test(text) || (previousGradeTopic && /\b(?:estoy|voy|me va) peor\b/.test(text));
  const compareHigh = highestCourse.test(text) || (previousGradeTopic && /\b(?:estoy|voy|me va) mejor\b/.test(text));
  const goal = /\b(?:que nota (?:minima )?necesito|nota minima para (?:llegar|aprobar|alcanzar))\b/.test(text)
    || (previousGradeTopic && /\bcuanto necesito\b/.test(text));
  const grades = gradeTopic.test(text) || compareLow || compareHigh || strugglingCourses;
  const catalog = courseList.test(phrase(text));
  if (!tasks && !exams && !goal && !grades && !advice && !catalog) return null;
  if (catalog && !tasks && !exams && !goal && !grades && !advice) {
    return data.courses.length ? `Llevas ${data.courses.length} ${data.courses.length === 1 ? 'curso' : 'cursos'} en AdamIA:\n${data.courses.map(course => `• ${course.name}`).join('\n')}`
      : 'Todavía no tienes cursos asignados en AdamIA.';
  }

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
  const previousNames = previousGradeTopic && /\b(?:cual|cuanto|y en|y cuanto|ese curso)\b/.test(text)
    ? data.courses.filter(course => ` ${phrase(previous)} `.includes(` ${phrase(course.name)} `)) : [];
  let courses = selected ? [selected] : named.length ? named : previousNames.length ? previousNames : data.courses;
  const average = (courseId: string) => gradeSummary(data.grades.filter(grade => grade.courseId === courseId), 0).average;
  const ranked = courses.flatMap(course => {
    const score = average(course.id);
    return score === null ? [] : [{ course, score }];
  }).sort((a, b) => a.score - b.score);
  if (goal && !selected && !named.length && !previousNames.length && ranked.length) {
    if (lowestCourse.test(previous)) courses = [ranked[0].course];
    if (highestCourse.test(previous)) courses = [ranked[ranked.length - 1].course];
  }
  const scope = selected || named.length ? new Set(courses.map(course => course.id)) : null;
  const courseLabel = (id?: string) => data.courses.find(course => course.id === id)?.name;
  const assignments = (data.classPosts ?? []).flatMap(post => {
    const course = data.courses.find(item => item.academicClassId === post.academic_class_id);
    return course && post.kind === 'task' && post.due_on ? [{ title: post.title, courseId: course.id, due: post.due_on, priority: null }] : [];
  });
  const pendingTasks = [...data.tasks.filter(task => task.status !== 'Completada'), ...assignments];
  const items: string[] = [];

  function studyAdvice(entry?: (typeof ranked)[number]) {
    if (!entry) return 'Empieza por revisar qué evaluación viene primero y pide a tu docente los criterios de la próxima entrega.';
    const { course, score } = entry;
    const unit = course.units?.[0];
    const task = pendingTasks.filter(item => item.courseId === course.id && item.due >= today)
      .sort((a, b) => a.due.localeCompare(b.due))[0];
    const exam = data.events.filter(item => item.courseId === course.id && item.type === 'Examen' && item.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    return [
      `Empieza por ${course.name}. Tu nota registrada ahí es ${decimal.format(score)}/20.`,
      '1. Dedica 20 minutos a revisar la última evaluación. Anota dos errores y por qué ocurrieron.',
      `2. Practica durante 30 minutos ${unit ? `la unidad «${unit}»` : 'los temas donde encontraste esos errores'}. Resuelve un ejercicio sin mirar la solución y corrígelo al final.`,
      exam && (!task || exam.date <= task.due) ? `3. Antes de «${exam.title}» del ${dateLabel(exam.date)}, haz un simulacro corto y revisa tus errores.`
        : task ? `3. Aplica lo que practicaste a «${task.title}», que se entrega el ${dateLabel(task.due)}.`
          : '3. Al día siguiente, intenta un ejercicio parecido sin apuntes. Si repites un error, lleva esa duda a clase o tutoría.',
    ].join('\n');
  }
  if (strugglingCourses) {
    if (!ranked.length) return 'Aún no tienes notas registradas para identificar qué cursos requieren apoyo.';
    const belowPassing = ranked.filter(({ course, score }) => score < (course.passingGrade ?? data.profile.passingGrade));
    const summary = belowPassing.length
      ? `Cursos con promedio por debajo de la nota mínima:\n${belowPassing.map(({ course, score }) => `${course.name}: ${decimal.format(score)}/20 (mínimo ${decimal.format(course.passingGrade ?? data.profile.passingGrade)}/20)`).join('\n')}`
      : `Ningún curso está por debajo de la nota mínima para aprobar. Tu promedio más bajo está en ${ranked[0].course.name} (${decimal.format(ranked[0].score)}/20).`;
    return advice ? `${summary}\n\n${studyAdvice(belowPassing[0] ?? ranked[0])}` : summary;
  }
  if (advice && !compareLow && !compareHigh && !goal) return studyAdvice(ranked[0]);

  if (compareLow || compareHigh) {
    const edge = compareLow ? ranked[0] : ranked[ranked.length - 1];
    if (!edge) return 'Aún no tienes notas registradas para comparar.';
    const tied = ranked.filter(row => row.score === edge.score);
    const score = `${decimal.format(edge.score)}/20`;
    const names = tied.map(row => row.course.name).join(' y ');
    const remainder = ranked.filter(row => row.score !== edge.score);
    const lead = ranked.length === 1
      ? `${names} es el único curso con nota en este contexto: ${score}.`
      : tied.length === ranked.length
        ? `Los cursos con nota tienen el mismo resultado: ${score} en ${names}.`
        : `${compareLow ? 'Tu nota más baja está en' : 'Tu nota más alta está en'} ${names} (${score}).`;
    items.push([
      lead,
      remainder.length ? `Para comparar: ${remainder.map(row => `${row.course.name} ${decimal.format(row.score)}/20`).join(' · ')}.` : '',
      compareLow && !advice && tied.length < ranked.length ? `Prioriza ${names}. Revisa los temas donde tuviste errores y practica un ejercicio de cada uno.` : '',
      ranked.length < courses.length ? 'La comparación incluye los cursos con nota registrada.' : '',
    ].filter(Boolean).join('\n'));
    if (advice) items.push(studyAdvice(edge));
    if (!tasks && !exams && !goal) return items.join('\n\n');
  }

  if (tasks) {
    const priority = { Alta: 0, Media: 1, Baja: 2 };
    const order = (task: typeof pendingTasks[number]) => task.priority === null ? 1 : priority[task.priority];
    const pending = pendingTasks.filter(task => !scope || scope.has(task.courseId))
      .sort((a, b) => a.due.localeCompare(b.due) || order(a) - order(b));
    items.push(pending.length ? [
      `Empieza por ${pending[0].title}. ${pending[0].due < today ? 'Su fecha de entrega ya pasó.' : `Se entrega el ${dateLabel(pending[0].due)}.`}`,
      ...pending.slice(0, 5).map((task, index) => `${index + 1}. ${task.title}${courseLabel(task.courseId) ? ` · ${courseLabel(task.courseId)}` : ''} · ${dateLabel(task.due)}${task.due < today ? ' (vencida)' : ''} · ${task.priority === null ? 'asignada por el docente' : `prioridad ${task.priority.toLowerCase()}`}.`),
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
  if ((grades && !compareLow && !compareHigh) || goal) {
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
