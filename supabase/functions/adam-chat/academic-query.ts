import type { AcademicSnapshot } from './agent-data.ts';
import type { AcademicNeeds } from './agent-detector.ts';
import { weekWindow } from './context.ts';
import { finiteAverage, minimumGrade, weightedProgress } from '../../../src/academic/calculations.ts';

const rules = {
  scenario: /\b(?:si (?:saco|obtengo|consigo|me ponen|me va con)|con un)\s*-?\d/,
  target: /\b(?:cuanto (?:necesito|me falta|tendria que sacar)|que (?:nota|calificacion) (?:minima )?(?:necesito|debo|tendria que)|nota minima (?:para|que))\b/,
  forecast: /\b(?:pued[oa]|podria|podre|alcanz\w*|posible|probab\w*|lleg\w*)\b.*\b(?:aprobar|pasar|salvar)\b|\b(?:apruebo|paso) (?:todos?|el curso)\b/,
  recommendations: /\b(?:que .*recomen\w*|(?:recomen\w*|sugeren\w*).*)\b.*\b(?:profesor\w*|docente\w*|profes?)\b|\b(?:profesor\w*|docente\w*)\b.*\brecomen\w*\b/,
  agenda: /\b(?:esta semana|de aqui al domingo|resto de la semana)\b.*\b(?:pendiente|examen|tarea|agenda|calendario|entrega|tengo)\w*\b|\b(?:pendiente|examen|tarea|agenda|calendario|entrega|tengo)\w*\b.*\b(?:esta semana|de aqui al domingo|resto de la semana)\b/,
<<<<<<< HEAD
  tasks: /\b(?:prioriz\w* (?:mis )?tareas|tareas pendientes|mis (?:proximas )?tareas|que tareas (?:tengo|entrego)|que (?:tarea|entrega) (?:va|hago) primero)\b/,
  exams: /\b(?:proximos? examen\w*|mis examenes|que examenes tengo|cuando (?:es|son) (?:el|los|mi|mis) examen\w*)\b/,
  attendance: /\b(?:mi asistencia|mis (?:faltas|inasistencias|tardanzas)|cuantas? (?:faltas|inasistencias|tardanzas)|cuantas veces falte)\b/,
  risk: /\b(?:riesgo academico|desaprobando)\b|\b(?:estoy|voy|me va|me esta yendo|cursos?|materias?)\b.*\b(?:riesgo|mal)\b|\b(?:bajo rendimiento|notas bajas)\b/,
  priority: /\b(?:cual|curso|materia|debo|deberia|conviene|necesito|que)\b.*\b(?:prioriz\w*|reforz\w*|enfoc\w*|preocup\w*|estudiar mas|va peor|voy peor|estoy peor|va mejor|voy mejor|estoy mejor)\b|\b(?:nota|promedio) mas (?:baj[oa]|alt[oa])\b/,
  catalog: /\b(?:que (?:cursos?|materias|asignaturas) (?:llevo|estoy llevando|tengo|curso|me asignaron|estoy cursando)|(?:lista\w*|muestra\w*|cuales son|dime) (?:la lista de )?mis (?:cursos|materias|asignaturas))\b|^(?:mis cursos|mis materias)$/,
  teacher: /\b(?:(?:quien es|como se llama) (?:mi|el|la) |nombre (?:de mi|del|de la) )(?:profesor\w*|docente\w*)\b|\b(?:quien (?:me )?(?:dicta|ensena)|que (?:docente|profesor\w*) (?:dicta|ensena))\b/,
  grades: /\b(?:(?:como|que tal) (?:voy|me va|me esta yendo|ando)|mi (?:nota|promedio|avance)|mis (?:notas|calificaciones)|que (?:notas|calificaciones) tengo|nota actual|promedio (?:actual|general|global)|(?:que nota|cuanto) saque)\b/,
=======
  tasks: /\b(?:prioriz\w* (?:mis )?tareas|tareas pendientes|mis proximas tareas|que tareas (?:tengo|entrego)|que (?:tarea|entrega) (?:va|hago) primero|que tengo pendiente|que debo entregar|mis entregas pendientes|tareas atrasadas)\b/,
  exams: /\b(?:proximos? examen\w*|que examenes tengo|cuando (?:es|son) (?:mi|mis) examen\w*)\b/,
  attendance: /\b(?:mi asistencia|mis (?:faltas|inasistencias|tardanzas)|cuantas? (?:faltas|inasistencias|tardanzas)|cuantas veces falte|como (?:voy|estoy) (?:con )?(?:mi )?asistencia|tengo (?:muchas? )?faltas|porcentaje de (?:faltas|asistencia))\b/,
  risk: /\b(?:riesgo academico|desaprobando)\b|\b(?:estoy|voy|me va|me esta yendo|cursos?|materias?)\b.*\b(?:riesgo|mal)\b|\b(?:bajo rendimiento|notas bajas)\b/,
  priority: /\b(?:cual|curso|materia|debo|deberia|conviene|necesito|que)\b.*\b(?:prioriz\w*|reforz\w*|enfoc\w*|preocup\w*|estudiar mas|va peor|voy peor|estoy peor|va mejor|voy mejor|estoy mejor)\b|\b(?:nota|promedio) mas (?:baj[oa]|alt[oa])\b/,
  catalog: /\b(?:que (?:cursos?|materias|asignaturas) (?:llevo|estoy llevando|tengo|curso|me asignaron|estoy cursando)|(?:lista\w*|muestra\w*|cuales son|dime) (?:la lista de )?mis (?:cursos|materias|asignaturas))\b|^(?:mis cursos|mis materias)$/,
  gradeDetails: /\b(?:todas? (?:las )?(?:notas|calificaciones|evaluaciones)|(?:pasame|muestrame|dime|lista|detalla|ensename) (?:todas? (?:las )?)?(?:notas|calificaciones|evaluaciones)|(?:notas|calificaciones|evaluaciones) (?:que tengo|registradas|rendidas)|que (?:notas?|calificaciones?) tengo|(?:mis )?(?:notas|calificaciones|evaluaciones) (?:de|en)|(?:mi|la) ultima (?:nota|calificacion))\b/,
  grades: /\b(?:(?:como|que tal) (?:voy|me va|me esta yendo|ando)|mi (?:nota|promedio|avance)|mis (?:notas|calificaciones)|que (?:notas|calificaciones) tengo|nota actual|promedio actual)\b/,
>>>>>>> 7ef6df49a74f09d0947d2b4c580a9c1d144993bc
} as const;

export type AcademicQuery = keyof typeof rules;
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const words = (text: string) => normalize(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const format = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const mark = (grade: number) => `${format.format(grade)}/20`;
const percent = (value: number) => `${format.format(value)} %`;

export function academicQuery(question: string): AcademicQuery | null {
  const text = normalize(question).replace(/^[¿¡\s]+/, '');
  if (/^(?:por favor[, ]+)?(?:crea|agrega|anade|guarda|edita|elimina|cambia|registra|mueve|completa)\b/.test(text)) return null;
  if (/^(?:explica(?:me)?|ensena(?:me)?|resuelve|demuestra|que es|como se)\b/.test(text) && !/\b(?:mi|mis|estoy|voy)\b/.test(text)) return null;
  return (Object.keys(rules) as AcademicQuery[]).find(intent => rules[intent].test(intent === 'catalog' ? words(text) : text)) ?? null;
}

export function resolveAcademicScope(snapshot: AcademicSnapshot, question: string, query: AcademicQuery | null, previousCourse?: string) {
  const text = ` ${words(question)} `;
  const mentioned = snapshot.cursos.filter(course => text.includes(` ${words(course.nombre)} `));
  const named = mentioned.filter(course => !mentioned.some(other => other.id !== course.id && words(other.nombre).length > words(course.nombre).length
    && ` ${words(other.nombre)} `.includes(` ${words(course.nombre)} `)));
  if (named.length) return named.map(course => course.id);
  if (snapshot.cursoSeleccionado) return [snapshot.cursoSeleccionado];
  if (previousCourse && snapshot.cursos.some(course => course.id === previousCourse)
    && !/\b(?:todos?|ambos|mis cursos|mis materias)\b/.test(text)
    && (query === null || query === 'scenario' || query === 'target' || query === 'risk'
      || /\b(?:ese curso|esa materia|esa asignatura|ese promedio|ese mismo curso)\b/.test(text))) return [previousCourse];
  return snapshot.cursos.map(course => course.id);
}

export function answerAcademicQuery(query: AcademicQuery, question: string, snapshot: AcademicSnapshot, needs: AcademicNeeds | undefined, previousCourse?: string) {
  const ids = resolveAcademicScope(snapshot, question, query, previousCourse);
  const courses = snapshot.cursos.filter(course => ids.includes(course.id));
  const ranked = (needs?.courses ?? []).filter(course => ids.includes(course.id));
  const outcomes = new Map(snapshot.calculosVerificados.map(outcome => [outcome.courseId, outcome]));
  const scoped = (id: string | null) => id ? ids.includes(id) : !snapshot.cursoSeleccionado && courses.length === snapshot.cursos.length;
  const label = (id: string | null) => courses.find(course => course.id === id)?.nombre;
  const result = (answer: string, focus = courses.length === 1 ? courses[0].id : undefined) => ({ answer, focus });
  const listing = (lines: string[], empty: string, heading?: string) => result(lines.length ? [...(heading ? [heading] : []), ...lines.map(line => `• ${line}`)].join('\n') : empty);
  const riskReasons = ({ outcome, attendance }: AcademicNeeds['courses'][number]) => {
    const reasons = [];
    if (outcome?.promedioEvaluado != null && outcome.promedioEvaluado < outcome.meta) {
      reasons.push(`promedio de ${mark(outcome.promedioEvaluado)} frente a una meta de ${mark(outcome.meta)}`);
    }
    if (outcome && !outcome.alcanzable) reasons.push('la meta ya supera el máximo alcanzable con el peso restante');
    if (attendance?.sessions && attendance.absences * 100 / attendance.sessions >= attendance.absence_threshold) {
      reasons.push(`${attendance.absences} faltas en ${attendance.sessions} sesiones (${percent(attendance.absences * 100 / attendance.sessions)}, umbral ${percent(attendance.absence_threshold)})`);
    }
    return reasons.join(' y ');
  };
  if (query === 'catalog') {
    return listing(courses.map(course => course.nombre), 'Todavía no tienes cursos asignados en AdamIA.',
      `Tienes ${courses.length} ${courses.length === 1 ? 'curso' : 'cursos'} en esta consulta.`);
  }
  if (query === 'tasks' || query === 'exams' || query === 'agenda') {
    const week = query === 'agenda' ? weekWindow(snapshot.fechaLocal) : null;
    const within = (date: string) => !week || (date >= week.start && date <= week.end);
    const tasks = query === 'exams' ? [] : snapshot.tareasPendientes.filter(task => task.status !== 'Completada' && scoped(task.course_id) && within(task.due))
      .map(task => ({ day: task.due, text: `Tarea: ${task.title}${task.due < snapshot.fechaLocal ? ' (vencida)' : ''}`, course: task.course_id }));
    const exams = query === 'tasks' ? [] : snapshot.proximosExamenes.filter(exam => scoped(exam.course_id) && exam.date >= snapshot.fechaLocal && within(exam.date))
      .map(exam => ({ day: exam.date, text: `Examen: ${exam.title}${exam.time ? ` a las ${exam.time.slice(0, 5)}` : ''}`, course: exam.course_id }));
    const calendar = week ? snapshot.calendario.filter(event => scoped(event.course_id) && within(event.date))
      .map(event => ({ day: event.date, text: `${event.type}: ${event.title}${event.time ? ` a las ${event.time.slice(0, 5)}` : ''}`, course: event.course_id })) : [];
    const entries = [...tasks, ...exams, ...calendar].sort((a, b) => a.day.localeCompare(b.day));
    return listing(entries.slice(0, 12).map(entry => `${entry.day} · ${entry.text}${label(entry.course) ? ` · ${label(entry.course)}` : ''}`),
      week ? 'No veo tareas, exámenes ni eventos registrados para lo que queda de esta semana.' : `No hay ${query === 'tasks' ? 'tareas pendientes' : 'exámenes próximos'} en este contexto.`,
      week ? `Agenda registrada del ${week.start} al ${week.end}${entries.length > 12 ? ' (primeros 12 registros)' : ''}` : entries.length > 12 ? 'Primeros 12 registros por fecha' : undefined);
  }
  if (query === 'recommendations') return snapshot.recomendacionesDocentes === null
    ? result('El registro de recomendaciones docentes no está disponible en este momento.')
    : listing(snapshot.recomendacionesDocentes.filter(row => scoped(row.course_id))
      .slice(0, 5)
      .map(row => `${label(row.course_id)} · ${row.created_at.slice(0, 10)}: «${row.advice}»`), 'No encontré recomendaciones publicadas por tus docentes.', 'Recomendaciones registradas por tus docentes');
  if (!courses.length) return result('Aún no tienes cursos en el contexto de esta consulta.');
  if (query === 'gradeDetails') {
    const asksForCourse = /\b(?:notas|calificaciones|evaluaciones)\b.*\b(?:de|en)\s+(?!todos? los cursos|mis cursos|cada curso)\S/.test(normalize(question));
    const namedCourse = snapshot.cursos.some(course => ` ${words(question)} `.includes(` ${words(course.nombre)} `));
    if (asksForCourse && !namedCourse) return { answer: snapshot.cursoSeleccionado
      ? `El contexto actual es ${courses[0].nombre}. Abre el asistente desde el curso que quieres consultar.`
      : 'No encontre ese curso en tu cuenta. Escribe su nombre como aparece en Mis cursos.', focus: undefined };
    const evaluations = snapshot.evaluacionesRecientes.filter(grade => ids.includes(grade.course_id));
    if (!evaluations.length) return result(`No hay calificaciones individuales registradas${courses.length === 1 ? ` en ${courses[0].nombre}` : ' en los cursos consultados'}.`);
    const lines = evaluations.map(grade => `${label(grade.course_id) ?? 'Curso'} - ${grade.title}: ${mark(grade.score)}${Number.isFinite(grade.weight) ? ` - ${percent(grade.weight)} del curso` : ''}${grade.assessed_on ? ` - ${grade.assessed_on}` : ''}`);
    const limitNote = evaluations.length === 100 ? ' Se muestran las 100 calificaciones mas recientes.' : '';
    const omittedNote = snapshot.cursosOmitidosDelContexto ? ` Hay ${snapshot.cursosOmitidosDelContexto} cursos fuera de esta consulta.` : '';
    return result(`${lines.join('\n')}${limitNote}${omittedNote}`, courses.length === 1 ? courses[0].id : undefined);
  }
  if (/\b(?:del curso|en el curso|de la asignatura|(?:mi nota|mi promedio|nota actual) en)\s+(?!(?:mis|el|la|este|ese)\b)\S/.test(normalize(question)) && courses.length === snapshot.cursos.length
    && !courses.some(course => ` ${words(question)} `.includes(` ${words(course.nombre)} `))) {
    return { answer: snapshot.cursoSeleccionado ? `El contexto actual es ${courses[0].nombre}. Abre el asistente desde el otro curso para consultar sus datos.`
      : 'No encontré ese curso en tu cuenta. Escribe su nombre como aparece en Mis cursos.', focus: undefined };
  }
  if (query === 'teacher') return listing(courses.map(course => `${course.nombre}: ${course.docente || 'nombre del docente sin registrar'}.`),
    'No encontré docentes en los cursos consultados.');
  if (query === 'attendance') return listing(snapshot.asistencia.filter(row => scoped(row.course_id))
    .map(row => `${label(row.course_id)}: ${row.absences} faltas y ${row.late} tardanzas en ${row.sessions} sesiones.`), 'Todavía no hay asistencia registrada para los cursos consultados.');
  if (query === 'risk') {
    const difficult = ranked.filter(course => course.difficult);
    if (!difficult.length) return result('Los indicadores disponibles no muestran señales de riesgo en los cursos consultados.'
      + (ranked.some(course => course.outcome?.promedioEvaluado == null) ? ' Hay cursos sin notas suficientes para valorar el rendimiento.' : ''));
    return { ...listing(difficult.map(course => `${course.name}: ${riskReasons(course)}.`), '', 'Estas señales explican el riesgo académico registrado'),
      focus: difficult.length === 1 ? difficult[0].id : undefined };
  }
  if (query === 'priority') {
    const best = /\b(?:mejor|mas alt[oa]|mayor)\b/.test(normalize(question));
    const edge = /\b(?:mejor|peor|mas baj[oa]|mas alt[oa]|menor|mayor)\b/.test(normalize(question));
    const withGrades = ranked.filter(course => course.outcome?.promedioEvaluado != null);
    if (edge && withGrades.length) {
      const score = (best ? Math.max : Math.min)(...withGrades.map(course => course.outcome!.promedioEvaluado!));
      const tied = withGrades.filter(course => course.outcome!.promedioEvaluado === score);
      const advice = /\b(?:para mejorar|puedo hacer|me recomiendas)\b/.test(normalize(question))
        ? ' Revisa la última evaluación, anota tus errores y practica con ejercicios del tema antes de la siguiente entrega.' : '';
      return result(`Tu promedio ${best ? 'más alto' : 'más bajo'} es ${mark(score)} en ${tied.map(course => course.name).join(' y ')}.${advice}`, tied.length === 1 ? tied[0].id : undefined);
    }
    const first = ranked.find(course => course.difficult || course.deadlines.length) ?? [...withGrades]
      .sort((a, b) => a.outcome!.promedioEvaluado! - b.outcome!.promedioEvaluado!)[0];
    if (!first) return result('Todavía no hay notas, fechas próximas ni señales suficientes para ordenar los cursos.');
    return result(`Prioriza ${first.name}. ${first.difficult ? `Señales: ${riskReasons(first)}.` : first.deadlines.length
      ? `Su primer pendiente es el ${first.deadlines[0]}.` : `Tiene tu promedio más bajo entre los cursos con nota, ${mark(first.outcome!.promedioEvaluado!)}.`}`, first.id);
  }
  if (query === 'scenario') {
    const score = Number(/\b(?:saco|obtengo|consigo|me ponen|me va con|con un)\s*(-?\d+(?:[.,]\d+)?)/.exec(normalize(question))?.[1]?.replace(',', '.'));
    if (!Number.isFinite(score) || score < 0 || score > 20) return result('Indica una nota entre 0 y 20.');
    if (courses.length !== 1) return result('¿En cuál de tus cursos quieres simular esa nota?');
    const outcome = outcomes.get(courses[0].id);
    if (!outcome) return result('No pude consultar los pesos de ese curso.');
    if (!outcome.pesoPendiente) return result(`${outcome.curso} ya tiene el 100 % evaluado. Tu nota final registrada es ${mark(outcome.notaFinal!)}.`);
    const projected = outcome.aportePonderado + score * outcome.pesoPendiente / 100;
    const detail = `Si promedias ${mark(score)} en todo el ${percent(outcome.pesoPendiente)} pendiente de ${outcome.curso}, tu nota final sería ${mark(projected)}. ${projected + 1e-9 >= outcome.meta ? 'Alcanzarías' : 'Quedarías por debajo de'} la meta configurada de ${mark(outcome.meta)}.`;
    return result(`Para estimar una sola evaluación necesito su peso. ${detail}`);
  }
  const requestedGoal = /\b(?:para (?:llegar(?: a)?|alcanzar|sacar)|meta(?: de)?)\s+(-?\d+(?:[.,]\d+)?)\b/.exec(normalize(question));
  const target = requestedGoal ? Number(requestedGoal[1].replace(',', '.')) : null;
  if (query === 'target' && target !== null && (target < 0 || target > 20)) return result('Indica una meta entre 0 y 20.');
  const lines = courses.map(course => {
    const outcome = outcomes.get(course.id);
    if (!outcome) return `${course.nombre}: no se pudieron consultar los pesos.`;
    if (query === 'grades') return `${course.nombre}: ${outcome.promedioEvaluado === null ? 'sin notas registradas' : `${mark(outcome.promedioEvaluado)} de promedio con ${percent(outcome.pesoEvaluado)} evaluado`}.`;
    const goal = query === 'target' ? target ?? outcome.meta : outcome.meta;
    if (!outcome.pesoPendiente) return `${course.nombre}: nota final ${mark(outcome.notaFinal!)}. ${outcome.aportePonderado >= goal ? 'Meta alcanzada' : 'Meta sin alcanzar'} (${mark(goal)}).`;
    const needed = minimumGrade(weightedProgress(outcome.aportePonderado, outcome.pesoEvaluado, goal).needed)!;
    return `${course.nombre}: ${needed > 20 ? `alcanzar ${mark(goal)} requeriría superar 20/20` : `necesitas ${mark(needed)} de promedio en el ${percent(outcome.pesoPendiente)} pendiente para llegar a ${mark(goal)}`}${outcome.pesoEvaluado ? '' : ' (todavía sin evaluaciones calificadas)'}.`;
  });
  const known = courses.map(course => outcomes.get(course.id)).filter(outcome => outcome !== undefined);
  if (query === 'grades' && /\bpromedio (?:general|global)\b/.test(normalize(question))) {
    const average = finiteAverage(known.map(outcome => weightedProgress(outcome.aportePonderado, outcome.pesoEvaluado, outcome.meta).average));
    const summary = average === null ? 'Aún no tienes notas para calcular un promedio.'
      : `Tu promedio de los cursos con notas en esta consulta es ${mark(average)}.`;
    if (snapshot.cursosOmitidosDelContexto) lines.push(`Hay ${snapshot.cursosOmitidosDelContexto} cursos fuera de esta consulta.`);
    return listing(lines, summary, summary);
  }
  if (query === 'grades' && /\b(?:mis (?:notas|calificaciones)|que (?:notas|calificaciones) tengo|(?:que nota|cuanto) saque)\b/.test(normalize(question))) {
    const recent = snapshot.evaluacionesRecientes.filter(row => scoped(row.course_id));
    const text = ` ${words(question)} `;
    const named = recent.filter(row => words(row.title) && text.includes(` ${words(row.title)} `));
    if (recent.length && !named.length && /\bsaque en\b/.test(text)) {
      return result('Escribe el nombre de la evaluación como aparece en Calificaciones para localizar su nota.');
    }
    return listing((named.length ? named : recent).slice(0, 12).map(row =>
      `${label(row.course_id)} · ${row.title}: ${mark(row.score)} (peso ${percent(row.weight)}).`),
    'No encontré calificaciones registradas para los cursos consultados.', 'Calificaciones registradas');
  }
  const forecast = known.some(outcome => !outcome.alcanzable) ? 'Hay metas fuera de alcance con los pesos registrados.'
    : known.length === courses.length ? 'Con los pesos registrados, todavía es posible alcanzar todas las metas. Este es el resultado que necesitas en cada curso.'
      : 'Puedo estimar lo que necesitas en los cursos con pesos disponibles.';
  const heading = query === 'forecast' ? forecast
    : query === 'grades' ? 'Así vas con las evaluaciones registradas' : 'Nota necesaria según el peso pendiente';
  if (snapshot.cursosOmitidosDelContexto) lines.push(`Hay ${snapshot.cursosOmitidosDelContexto} cursos fuera de esta consulta. Puedes revisarlos desde su ficha.`);
  return listing(lines, '', heading);
}
