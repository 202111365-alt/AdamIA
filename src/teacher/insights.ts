import { analyzeRisk, courseKey, dataForCourse, statusLabels, summarizeCourses, type StudentRecord, type TeacherData } from './domain.ts';

export type TeacherScope = { course?: string; recordId?: string };
export type TeacherAnswer = { text: string; recordIds: string[]; intent: string };
export const normalizeQuestion = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9@.]+/g, ' ').replace(/\.+(?=\s|$)/g, ' ').trim();
export const limaDay = (date = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(date);

export function teacherScope(data: TeacherData, scope: TeacherScope, question = '') {
  let selected = scope.course ? dataForCourse(data, courseKey(scope.course)) : data;
  if (scope.course && !selected.records.length) throw new Error('El curso seleccionado no está disponible.');
  if (!scope.course && !scope.recordId && /estudiante|alumno|mensaje|apoy|seguimiento/.test(normalizeQuestion(question))) {
    const query = ` ${normalizeQuestion(question)} `;
    const mentioned = summarizeCourses(data).filter(course => query.includes(` ${normalizeQuestion(course.name)} `));
    if (mentioned.length === 1) selected = dataForCourse(data, mentioned[0].key);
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

export function teacherDataAnswer(data: TeacherData, question: string, scope: TeacherScope = {}, today = limaDay()): TeacherAnswer {
  const selected = teacherScope(data, scope, question);
  const text = normalizeQuestion(question);
  const answer = (text: string, recordIds: string[] = [], intent = 'summary') => ({ text, recordIds, intent });
  if (!selected.records.length) return answer('Todavía no hay estudiantes en el contexto seleccionado. Registra sus notas y asistencia en Mis cursos para poder analizarlos.', [], 'empty');
  const named = scope.recordId ? selected.records : findNamedRecords(selected, question);
  const wantsDraft = /mensaje|redact|decirle|que le digo|escribirle|escribele|hablar|comunicar/.test(text);
  const wantsPlan = /plan|recom|apoy|ayud|estrateg|tutoria/.test(text);
  const wantsTrend = /evoluc|mejorado|empeorado|\bantes\b|semana pasada/.test(text);
  const wantsFollowup = /seguimiento|revision|pendiente|compromiso/.test(text);
  if ((wantsDraft || wantsPlan) && named.length > 1) return answer(`Hay más de un registro que coincide. Selecciona un estudiante y su curso para preparar un apoyo específico:\n\n${named.slice(0, 10).map(row => `• ${row.name} · ${row.course}`).join('\n')}`, named.slice(0, 10).map(row => row.id), 'clarify');
  if (wantsDraft && !named.length) return answer('Selecciona un estudiante en el contexto o escribe su nombre tal como aparece en el padrón. Así puedo preparar un mensaje con datos concretos y sin confundir personas.', [], 'clarify');
  if (named.length === 1 && (wantsDraft || wantsPlan || scope.recordId || /como|situacion|datos|riesgo|nota|asisten/.test(text))) {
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
  if (/curso|seccion|grupo/.test(text) && !/estudiante|alumno/.test(text)) {
    const courses = summarizeCourses(selected).sort((a, b) => b.atRisk / b.students - a.atRisk / a.students || (a.average ?? 21) - (b.average ?? 21));
    return answer(`Cursos para revisar primero\n\n${courses.map((course, i) => `${i + 1}. ${course.name}\n${course.atRisk} de ${course.students} estudiantes con señales (${Math.round(course.atRisk / course.students * 100)} %). Promedio registrado: ${course.average === null ? 'sin evaluar' : `${course.average.toFixed(1)}/20`}. Alertas activas: ${course.activeAlerts}.`).join('\n\n')}\n\nOrdenados por proporción de estudiantes con señales, y después por promedio. Esto no mide la calidad del profesor ni explica las causas. Revisa qué temas necesitan refuerzo antes de cambiar la estrategia de clase.`, [], 'courses');
  }
  if (/peor|prioriz|riesgo|atencion|estudiante|alumno|necesit|resumen|situacion|panorama/.test(text) || wantsPlan) {
    const ranked = prioritizeStudents(selected).filter(row => row.level !== 'bajo');
    if (!ranked.length) return answer('No se detectan señales activas con los parámetros y datos registrados. Eso no garantiza ausencia de dificultades: revisa las notas aún no evaluadas y mantén conversaciones periódicas.', [], 'priority');
    return answer(`Estudiantes que conviene atender primero (${ranked.length} registros con señales)\n\n${ranked.slice(0, 6).map(({ record }, i) => `${i + 1}. ${facts(record, selected)}`).join('\n\n')}\n\nPrioridad según cantidad de señales y nota actual. Son indicadores para ofrecer apoyo, no una clasificación de la capacidad del estudiante. Selecciona una ficha para revisar el contexto y preparar un plan.`, ranked.slice(0, 6).map(row => row.record.id), 'priority');
  }
  return answer('Puedo ayudarte a priorizar estudiantes con señales de riesgo, comparar cursos, proponer un plan de apoyo, redactar un mensaje o revisar seguimientos pendientes.\n\nPrueba con «¿Qué estudiantes necesitan atención primero?» o selecciona un estudiante y pide «Redacta un mensaje de apoyo». El análisis de datos usa reglas; para preguntas abiertas puedes activar IA generativa si está disponible.', [], 'help');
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
