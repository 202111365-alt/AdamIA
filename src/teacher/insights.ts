import { analyzeRisk, courseKey, dataForCourse, isSyntheticRoster, statusLabels, summarizeCourses, type StudentRecord, type TeacherData } from './domain.ts';

export type TeacherScope = { course?: string; recordId?: string };
export type TeacherAnswer = { text: string; recordIds: string[]; intent: string };
export const normalizeQuestion = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9@.]+/g, ' ').replace(/\.+(?=\s|$)/g, ' ').trim();
export const limaDay = (date = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(date);
const courseList = /\b(?:que (?:cursos?|materias|asignaturas) (?:llevo|estoy llevando|tengo|dicto|imparto|estoy dictando|me asignaron)|(?:cuales son|muestra(?:me)?|lista(?:me)?|dime) mis (?:cursos|materias|asignaturas)|^(?:mis cursos|mis materias)$)\b/;
const courseAnalysis = /\b(?:compar\w*|promedio|prioriz\w*|riesgo|peor|resumen|panorama)\b/;
const highestGrade = new RegExp([/\b(?:mejor(?:es)? (?:alumn[oa]s?|estudiantes?|notas?|calificaciones?)|(?:notas?|calificaciones?) (?:mas altas?|mayor(?:es)?)|(?:mayor|mas alta) (?:nota|calificacion))\b/.source, /\b(?:mejor(?:es)? (?:estudiantes?|alumn[oa]s?|rendimiento)|(?:mejor(?:es)?|mayor(?:es)?) (?:notas?|calificacion(?:es)?|promedios?)|(?:notas?|calificacion(?:es)?|promedios?) mas alt[oa]s?)\b/.source].join('|'));
const topStudentRanking = /\b(?:top(?:\s+\d+)?|ranking(?:\s+(?:de\s+)?\d+)?|\d+\s+mejores?|mejores?\s+(?:alumn[oa]s?|estudiantes?))\b/;
const teachingMaterials = /\b(?:prepara|crea|genera|disena|propone?|sugiere|elabora)\b.{0,60}\b(?:clases?|ejercicios?|rubricas?|examen(?:es)?|actividades|cuestionarios?|ejemplos?)\b/;

export function teacherScope(data: TeacherData, scope: TeacherScope, question = '') {
  let selected = scope.course ? dataForCourse(data, courseKey(scope.course)) : data;
  if (scope.course && !selected.records.length) throw new Error('El curso seleccionado no está disponible.');
  if (!scope.recordId) {
    const query = ` ${normalizeQuestion(question)} `;
    const mentioned = summarizeCourses(data).filter(course => query.includes(` ${normalizeQuestion(course.name)} `));
    if (mentioned.length === 1) {
      if (scope.course && courseKey(scope.course) !== mentioned[0].key) throw new Error(`La consulta menciona ${mentioned[0].name}. Cambia el curso seleccionado para revisar ese padrón.`);
      selected = dataForCourse(data, mentioned[0].key);
    } else if (!mentioned.length && /\b(?:mi curso de|en el curso de|del curso de)\s+\S/.test(query) && /estudiante|alumno|nota|riesgo/.test(query)) {
      throw new Error('No encontré ese curso en tu padrón. Selecciónalo en el menú del asistente.');
    }
  }
  if (scope.recordId) {
    if (!selected.records.some(row => row.id === scope.recordId)) throw new Error('El estudiante seleccionado no pertenece a este contexto.');
    const records = selected.records.filter(row => row.id === scope.recordId);
    const alerts = selected.alerts.filter(row => row.record_id === scope.recordId);
    selected = { ...selected, records, alerts, followups: selected.followups.filter(row => alerts.some(alert => alert.id === row.alert_id)) };
  }
  return selected;
}

export function prioritizeStudents(data: TeacherData) {
  return data.records.map(record => ({ record, ...analyzeRisk(record, data.rules) })).sort((a, b) =>
    b.reasons.length - a.reasons.length || (a.record.grade ?? 21) - (b.record.grade ?? 21)
      || (b.record.sessions ? b.record.absences / b.record.sessions : 0) - (a.record.sessions ? a.record.absences / a.record.sessions : 0)
      || a.record.name.localeCompare(b.record.name, 'es'));
}

function facts(record: StudentRecord, data: TeacherData) {
  const risk = analyzeRisk(record, data.rules);
  return `${record.name} · ${record.course}\nNota: ${record.grade === null ? 'sin evaluar' : `${record.grade}/20`}. Faltas: ${record.absences}/${record.sessions}${record.sessions ? ` (${(record.absences / record.sessions * 100).toFixed(1)} %)` : ''}. Tardanzas: ${record.late}.\n${risk.reasons.length ? `Señales: ${risk.reasons.join('; ')}.` : 'Sin señales de riesgo con los datos disponibles.'}`;
}

function suggestions(record: StudentRecord, data: TeacherData) {
  const steps = ['Conversar en privado y preguntar qué dificultades está encontrando, sin asumir sus causas.'];
  if (record.grade !== null && record.grade < data.rules.min_grade) steps.push('Revisar juntos la última evaluación, identificar temas pendientes y acordar una tutoría con práctica guiada.');
  if (record.absences > 0) steps.push('Conversar sobre las inasistencias y acordar cómo recuperar el contenido de las clases pendientes.');
  if (record.late >= data.rules.late_limit) steps.push('Revisar las dificultades para llegar a tiempo y acordar una meta de puntualidad alcanzable.');
  if (record.grade === null) steps.push('Registrar una evaluación antes de concluir cómo va su rendimiento.');
  steps.push('Acordar una fecha de revisión y registrar en Seguimiento los compromisos y los avances observados.');
  return steps.map((step, i) => `${i + 1}. ${step}`).join('\n');
}

function findNamedRecords(data: TeacherData, question: string) {
  const normalized = ` ${normalizeQuestion(question)} `;
  const exact = data.records.filter(record => normalized.includes(` ${normalizeQuestion(record.name)} `) || normalized.includes(` ${normalizeQuestion(record.email)} `));
  if (exact.length) return exact;
  // Only match unambiguous names; never guess from a pronoun or risk order.
  return data.records.filter(record => record.name.split(/\s+/).some(part => part.length >= 3 && normalized.includes(` ${normalizeQuestion(part)} `)));
}

function highestGradeAnswer(records: StudentRecord[], scope: TeacherScope): TeacherAnswer {
  const result = (text: string, recordIds: string[] = []): TeacherAnswer => ({ text, recordIds, intent: 'highest-grade' });
  if (scope.recordId) return result(`${records.some(record => record.grade !== null) ? '' : 'En esta ficha no hay notas registradas. '}Selecciona «Todo el grupo» en el campo Estudiante para comparar las calificaciones del curso.`);

  const gradedStudents = new Map<string, (StudentRecord & { grade: number })[]>();
  for (const row of records) {
    if (row.grade === null) continue;
    const key = row.email.trim().toLowerCase();
    const grades = gradedStudents.get(key) ?? [];
    grades.push({ ...row, grade: row.grade });
    gradedStudents.set(key, grades);
  }
  if (!gradedStudents.size) return result('El padrón aún no tiene calificaciones registradas para este grupo.');

  const ranked = [...gradedStudents.values()].map(grades => ({
    grades,
    hundredths: Math.round(grades.reduce((sum, row) => sum + Math.round(row.grade * 100), 0) / grades.length),
  }));
  const best = ranked.reduce((highest, row) => Math.max(highest, row.hundredths), 0);
  const winners = ranked.filter(row => row.hundredths === best);
  const visible = winners.slice(0, 6);
  const format = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
  const isSingleCourse = new Set(records.map(row => courseKey(row.course))).size === 1;
  const summary = isSingleCourse
    ? `La nota actual más alta en ${records[0].course} es ${format.format(best / 100)}/20.`
    : `El mayor promedio entre los cursos evaluados es ${format.format(best / 100)}/20.`;
  const evidence = visible.map(({ grades }) => {
    const student = grades[0];
    const name = isSyntheticRoster(student.email) ? `${student.name} (registro sintético)` : student.name;
    const notes = grades.map(row => `${row.course} ${format.format(row.grade)}/20`).join(' · ');
    return `• ${name} · ${notes}`;
  });
  const method = isSingleCourse
    ? 'Comparé las notas actuales del curso.'
    : 'Calculé el promedio de la nota actual de cada estudiante en sus cursos calificados, con el mismo peso por curso.';
  return result([
    summary,
    ...(winners.length > 1 ? [`Hay ${winners.length} estudiantes empatados.`] : []),
    ...evidence,
    ...(winners.length > visible.length ? [`Se muestran ${visible.length} de ${winners.length} fichas empatadas.`] : []),
    `Usé las notas del padrón docente. ${method} En cursos compartidos, la nota actual es el promedio ponderado de las evaluaciones calificadas.`,
  ].join('\n'), visible.flatMap(row => row.grades.map(grade => grade.id)));
}

export function teacherDataAnswer(data: TeacherData, question: string, scope: TeacherScope = {}, today = limaDay()): TeacherAnswer {
  const selected = teacherScope(data, scope, question);
  const text = normalizeQuestion(question);
  const answer = (text: string, recordIds: string[] = [], intent = 'summary') => ({ text, recordIds, intent });
  if (courseList.test(text)) {
    const courses = summarizeCourses(data);
    return answer(courses.length ? `Tienes ${courses.length} ${courses.length === 1 ? 'curso asignado' : 'cursos asignados'} en AdamIA:\n${courses.map(course => `• ${course.name}`).join('\n')}`
      : 'Todavía no tienes cursos asignados en AdamIA.', [], 'course-list');
  }
  if (/^(?:hola(?: como estas)?|buenas(?: tardes| noches)?|buenos dias|que tal|como estas)$/.test(text)) {
    return answer('¡Hola! Puedo ayudarte a revisar estudiantes, notas, alertas y seguimientos del padrón.', [], 'greeting');
  }
  if (/^(?:explica(?:me)?|ensena(?:me)?|que es|como se define|resuelve)\b/.test(text) || teachingMaterials.test(text)) return answer('', [], 'help');
  const noRecords = () => answer('Todavía no hay estudiantes en el contexto seleccionado. Puedes registrarlos en Mis cursos.', [], 'empty');
  const named = scope.recordId ? selected.records : findNamedRecords(selected, question);
  const wantsDraft = /mensaje|redact|decirle|que le digo|escribirle|escribele|hablar|comunicar/.test(text);
  const wantsPlan = /plan|recom|apoy|ayud|estrateg|tutoria/.test(text);
  const wantsTrend = /\b(?:evolucion (?:de (?:las? |los? )?|del )?(?:nota|rendimiento|asistencia)\w*|mejoraron?|empeoraron?|mejorado|empeorado|esta(?:n)? (?:mejorando|empeorando)|antes|semana pasada)\b/.test(text);
  const wantsFollowup = /seguimiento|revision|pendiente|compromiso/.test(text);
  const groupQuestion = /\b(?:estudiantes?|alumn[oa]s?|grupo)\b/.test(text);
  if (/\b(?:que|cuales) (?:estudiantes|alumnos) (?:tengo|estan inscritos|estan matriculados)\b/.test(text)) {
    const records = selected.records.slice(0, 12);
    return answer(`El padrón tiene ${selected.records.length} registros en este contexto:\n${records.map(record => `• ${record.name} · ${record.course}`).join('\n')}`, records.map(record => record.id), 'roster');
  }
  const wantsGrades = /\b(?:(?:notas?|calificaciones?) (?:mas baj\w*|menor\w*)|(?:peor\w*|menor\w*|baj\w*) (?:notas?|calificaciones?))\b/.test(text);
  const asksForLowGrades = /\b(?:por debajo del minimo|bajo el minimo|(?:notas?|calificaciones?) baj[oa]s?)\b/.test(text);
  if (groupQuestion && asksForLowGrades && !wantsTrend && !wantsDraft && !wantsPlan) {
    const minimum = selected.rules.min_grade;
    const graded = selected.records.filter(row => row.grade !== null);
    if (!graded.length) return answer('Todavía no hay notas registradas en este contexto.', [], 'low-grade');
    const below = graded.filter(row => row.grade! < minimum).sort((a, b) => a.grade! - b.grade!);
    if (!below.length) return answer(`No hay notas por debajo del mínimo configurado (${minimum}/20).`, [], 'low-grade');
    const shown = below.slice(0, 12);
    return answer(`Estudiantes con nota por debajo del mínimo configurado (${minimum}/20): ${below.length}\n${shown.map(row => `• ${row.name} · ${row.course} · ${row.grade}/20`).join('\n')}${shown.length < below.length ? `\nSe muestran ${shown.length} de ${below.length} registros.` : ''}`,
      shown.map(row => row.id), 'low-grade');
  }
  function extremeGrades(highest = false) {
    const intent = highest ? 'highest-grade' : 'lowest-grade';
    const scores = selected.records.flatMap(row => row.grade === null ? [] : [row.grade]);
    if (!scores.length) return answer('Todavía no hay notas registradas en este contexto.', [], intent);
    const score = highest ? Math.max(...scores) : Math.min(...scores);
    const rows = selected.records.filter(row => row.grade === score);
    const heading = highest ? `La nota más alta registrada es ${score}/20${rows.length > 1 ? `, con ${rows.length} registros empatados` : ''}.`
      : `Nota más baja registrada: ${score}/20.`;
    const shown = rows.slice(0, 12);
    return answer(`${heading}\n${shown.map(row => `• ${row.name} · ${row.course}`).join('\n')}${rows.length > shown.length ? `\nSe muestran ${shown.length} de ${rows.length} registros. Puedes elegir un curso para acotar la búsqueda.` : ''}`, shown.map(row => row.id), intent);
  }
  if (topStudentRanking.test(text) && /\b(?:estudiantes?|alumn[oa]s?|notas?|calificaciones?)\b/.test(text)) {
    const requested = /\btop\s+(\d{1,2})\b|\branking(?:\s+de)?\s+(\d{1,2})\b|\b(\d{1,2})\s+(?:mejores?|estudiantes?|alumn[oa]s?)\b/.exec(text);
    const count = Math.min(50, Math.max(1, Number(requested?.[1] || requested?.[2] || requested?.[3] || 10)));
    const byStudent = new Map<string, StudentRecord[]>();
    for (const record of selected.records) {
      if (record.grade === null || !Number.isFinite(record.grade)) continue;
      const key = record.email.trim().toLocaleLowerCase('es');
      byStudent.set(key, [...(byStudent.get(key) || []), record]);
    }
    const ranked = [...byStudent.values()].map(records => ({
      records,
      name: records[0].name,
      average: records.reduce((sum, record) => sum + Number(record.grade), 0) / records.length,
    })).sort((a, b) => b.average - a.average || a.name.localeCompare(b.name, 'es'));
    if (!ranked.length) return answer('No hay notas registradas para ordenar en este contexto.', [], 'top-students');
    const shown = ranked.slice(0, count);
    const format = (score: number) => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(score);
    const lines = shown.map((student, index) => {
      const grades = student.records.slice().sort((a, b) => a.course.localeCompare(b.course, 'es'))
        .map(record => `${record.course}: ${format(Number(record.grade))}/20`).join(' · ');
      return `${index + 1}. ${student.name} — promedio simple ${format(student.average)}/20 · ${grades}`;
    });
    const ungraded = selected.records.filter(record => record.grade === null).length;
    const courseLabel = summarizeCourses(selected).length === 1 ? 'el curso' : 'todos los cursos';
    return answer(`Los ${shown.length} mejores estudiantes por promedio simple de sus notas registradas en ${courseLabel} (sin ponderación por créditos). Se compararon ${ranked.length} estudiantes con nota; se omitieron ${ungraded} registros sin nota.\n\n${lines.join('\n')}`,
      shown.map(student => student.records.slice().sort((a, b) => Number(b.grade) - Number(a.grade))[0].id), 'top-students');
  }
  if (highestGrade.test(text) && !wantsTrend && !wantsDraft && !wantsPlan && !/\b(?:top|ranking|asistencia|faltas|puntualidad)\b|\b\d+\s+mejor/.test(text)) {
    return /\b(?:mayor (?:nota|calificacion)|(?:nota|calificacion) mas alta)\b/.test(text) ? extremeGrades(true) : highestGradeAnswer(selected.records, scope);
  }
  if (wantsGrades && groupQuestion && !wantsTrend) return extremeGrades();
  if ((wantsDraft || wantsPlan) && named.length > 1) return answer(`Hay más de un registro que coincide. Selecciona un estudiante y su curso para preparar un apoyo específico:\n\n${named.slice(0, 10).map(row => `• ${row.name} · ${row.course}`).join('\n')}`, named.slice(0, 10).map(row => row.id), 'clarify');
  if (wantsDraft && !named.length && /\b(?:decirle|escribirle|escribele|para (?:mi |el |la )?(?:alumn[oa]|estudiante)|mensaje (?:de apoyo )?para)\b/.test(text)) return answer('Selecciona un estudiante en el contexto o escribe su nombre tal como aparece en el padrón. Así puedo preparar un mensaje con datos concretos y sin confundir personas.', [], 'clarify');
  if (named.length === 1 && (wantsDraft || wantsPlan || /como (?:va|esta)|situacion|datos|riesgo|nota|asisten/.test(text))) {
    const record = named[0];
    const risk = analyzeRisk(record, selected.rules);
    const latest = selected.followups.filter(entry => selected.alerts.some(alert => alert.id === entry.alert_id && alert.record_id === record.id)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (wantsDraft) {
      const observations = [record.grade !== null && record.grade < data.rules.min_grade ? `la nota registrada es ${record.grade}/20` : '',
        record.absences ? `hay ${record.absences} inasistencia${record.absences === 1 ? '' : 's'}` : '',
        record.late >= data.rules.late_limit ? `se registran ${record.late} tardanzas` : ''].filter(Boolean);
      return answer(`Borrador para revisar antes de compartir\n\nHola, ${record.name.split(' ')[0]}. Quisiera conversar contigo sobre cómo te estás sintiendo en ${record.course}. ${observations.length ? `He observado que ${observations.join(' y ')}. ` : ''}Me gustaría conocer qué dificultades estás encontrando y acordar contigo una forma de apoyarte. Podemos revisar los temas pendientes y organizar una tutoría si te resulta útil. ¿Qué horario te vendría bien para conversar?\n\nEste borrador no se ha enviado ni guardado como intervención. Puedes ajustarlo al contexto de la conversación.`, [record.id], 'draft');
    }
    return answer(`${facts(record, selected)}\n\n${wantsTrend ? 'No hay una serie histórica de notas o asistencia para afirmar si mejoró o empeoró. Estos son sus indicadores actuales.\n\n' : ''}Propuesta de acompañamiento\n${suggestions(record, selected)}${latest ? `\n\nÚltima intervención registrada: ${latest.action}\nEstado registrado: ${statusLabels[latest.status]}${latest.due_on ? `. Revisión: ${latest.due_on}` : ''}.` : '\n\nTodavía no hay intervenciones registradas para este estudiante.'}${risk.level === 'bajo' ? '\n\nNo hay señales activas; confirma el contexto antes de abrir una intervención.' : ''}`, [record.id], 'support');
  }
  if (wantsTrend) return answer('El padrón contiene indicadores actuales y un historial de intervenciones, pero no una serie de notas por fecha. No puedo afirmar quién mejoró o empeoró con esa información. Puedes revisar los seguimientos y registrar una nueva evaluación para comparar después.', [], 'trend');
  if (wantsFollowup) {
    const active = selected.alerts.filter(alert => alert.status !== 'resuelto');
    if (!active.length) return answer('No hay casos activos de seguimiento en este contexto.', [], 'followup');
    const rows = active.map(alert => {
      const record = selected.records.find(row => row.id === alert.record_id)!;
      const latest = selected.followups.filter(entry => entry.alert_id === alert.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return { record, alert, latest };
    }).sort((a, b) => (a.latest?.due_on || '9999').localeCompare(b.latest?.due_on || '9999'));
    return answer(`Casos que requieren revisión (${active.length})\n\n${rows.slice(0, 8).map(({ record, alert, latest }) => `${record.name} · ${record.course}\n${statusLabels[alert.status]}. ${latest ? `Acción: ${latest.action}${latest.due_on ? `\nRevisión: ${latest.due_on}${latest.due_on < today ? ' · fecha pendiente ya vencida' : ''}` : '\nSin fecha de revisión.'}` : 'Aún no se ha registrado un plan de apoyo.'}`).join('\n\n')}\n\nUna fecha vencida no confirma que la intervención se haya realizado o incumplido; revisa el caso con el estudiante.`, rows.slice(0, 8).map(row => row.record.id), 'followup');
  }
  if (/curso|seccion|grupo/.test(text) && !/estudiante|alumno/.test(text) && courseAnalysis.test(text)) {
    if (!selected.records.length) return noRecords();
    const courses = summarizeCourses(selected).sort((a, b) => b.atRisk / b.students - a.atRisk / a.students || (a.average ?? 21) - (b.average ?? 21));
    return answer(`Cursos para revisar primero\n\n${courses.map((course, i) => `${i + 1}. ${course.name}\n${course.atRisk} de ${course.students} estudiantes con señales (${Math.round(course.atRisk / course.students * 100)} %). Promedio registrado: ${course.average === null ? 'sin evaluar' : `${course.average.toFixed(1)}/20`}. Alertas activas: ${course.activeAlerts}.`).join('\n\n')}\n\nOrdenados por proporción de estudiantes con señales, y después por promedio. Esto no mide la calidad del profesor ni explica las causas. Revisa qué temas necesitan refuerzo antes de cambiar la estrategia de clase.`, [], 'courses');
  }
  if (/peor|prioriz|riesgo|atencion|resumen|situacion|panorama/.test(text) || (wantsPlan && groupQuestion)) {
    if (!selected.records.length) return noRecords();
    const ranked = prioritizeStudents(selected).filter(row => row.level !== 'bajo');
    if (!ranked.length && /\bpeor\b/.test(text)) return extremeGrades();
    if (!ranked.length) return answer('No se detectan señales activas con los parámetros y datos registrados. Eso no garantiza ausencia de dificultades: revisa las notas aún no evaluadas y mantén conversaciones periódicas.', [], 'priority');
    if (wantsPlan) {
      const first = ranked.slice(0, 3);
      return answer(`Empieza por estos casos del padrón:\n\n${first.map(({ record }) => `${facts(record, selected)}\n${suggestions(record, selected)}`).join('\n\n')}`, first.map(row => row.record.id), 'priority');
    }
    return answer(`Estudiantes que conviene atender primero (${ranked.length} registros con señales)\n\n${ranked.slice(0, 6).map(({ record }, i) => `${i + 1}. ${facts(record, selected)}`).join('\n\n')}\n\nPrioridad según cantidad de señales y nota actual. Son indicadores para ofrecer apoyo, no una clasificación de la capacidad del estudiante. Selecciona una ficha para revisar el contexto y preparar un plan.`, ranked.slice(0, 6).map(row => row.record.id), 'priority');
  }
  return answer('', [], 'help');
}

export function teacherEvidence(data: TeacherData, scope: TeacherScope, question: string) {
  const selected = teacherScope(data, scope, question);
  const named = scope.recordId ? selected.records : findNamedRecords(selected, question);
  const ordered = prioritizeStudents(selected);
  const focused = [...named, ...ordered.map(row => row.record)].filter((record, index, all) => all.findIndex(item => item.id === record.id) === index).slice(0, 30);
  const ids = new Set(focused.map(record => record.id));
  return {
    scope: { course: scope.course || null, student: scope.recordId || null }, rules: selected.rules,
    totals: { records: selected.records.length, omittedRecords: Math.max(0, selected.records.length - focused.length) },
    courses: summarizeCourses(selected).slice(0, 30),
    // No email addresses, personal student data, conversations or study memory are sent.
    students: focused.map(record => ({ id: record.id, name: record.name, course: record.course, grade: record.grade,
      sessions: record.sessions, absences: record.absences, late: record.late, ...analyzeRisk(record, selected.rules) })),
    followups: selected.followups.filter(entry => selected.alerts.some(alert => alert.id === entry.alert_id && ids.has(alert.record_id)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12).map(entry => ({
        studentId: selected.alerts.find(alert => alert.id === entry.alert_id)?.record_id,
        comment: entry.comment.slice(0, 600), action: entry.action.slice(0, 600), dueOn: entry.due_on, status: entry.status, createdAt: entry.created_at,
      })),
  };
}
