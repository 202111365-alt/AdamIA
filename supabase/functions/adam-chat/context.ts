import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { InvalidInput } from './input.ts';
import type { Turn } from './provider.ts';
import type { ChatContextPermission } from '../../../src/academic/agent-execution.ts';
import { minimumGrade, weightedProgress } from '../../../src/academic/calculations.ts';
import { rankRelevant } from './relevance.ts';

export const limaDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());

type Course = { id: string; name: string; teacher?: string; units: string[]; academic_class_id?: string | null };
type Grade = { id: string; course_id: string; title: string; score: number; weight: number; assessed_on?: string };
type Outcome = { course_id: string; course_name: string; goal: number; weight: number; contribution: number };
type PendingTask = { course_id: string | null; title: string; due: string; priority: string; status: string };
type Exam = { course_id: string | null; title: string; date: string; time: string | null };
type ClassPost = { academic_class_id: string; kind: 'task' | 'exam'; title: string; due_on: string; starts_at: string | null };
type Attendance = { course_id: string; sessions: number; absences: number; late: number; absence_threshold: number };
type Recommendation = { course_id: string; advice: string; created_at: string };
type CalendarEvent = Exam & { type: string };

export function daysFrom(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function weekWindow(date: string) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return { start: date, end: daysFrom(date, (7 - weekday) % 7) };
}

export async function read<T>(query: PromiseLike<{ data: unknown; error: unknown }>) {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

export function summarizeOutcome(row: Outcome) {
  const goal = Number(row.goal);
  const weight = Number(row.weight);
  const contribution = Number(row.contribution);
  const { remaining, needed, average } = weightedProgress(contribution, weight, goal);
  const round = (value: number) => Math.round(value * 100) / 100;
  const minimum = minimumGrade(needed);
  const reachable = needed === null ? contribution >= goal : needed <= 20 + 1e-9;
  const targetSummary = minimum === null
    ? `Nota final: ${round(contribution)}/20 con el 100 % de peso evaluado. Meta de ${goal}/20 ${reachable ? 'alcanzada' : 'sin alcanzar'}.`
    : `Nota mínima necesaria: ${minimum}/20 de promedio en el ${remaining} % de peso pendiente para llegar a ${goal}/20.${reachable ? '' : ' La meta supera el máximo de 20/20.'}`;
  return { curso: row.course_name, courseId: row.course_id, meta: goal, pesoEvaluado: weight, pesoPendiente: remaining,
    aporteSobre20: round(contribution), aportePonderado: contribution, promedioEvaluado: average === null ? null : round(average),
    notaFinal: remaining ? null : round(contribution), notaMinimaEnPesoPendiente: minimum, alcanzable: reachable, resumenMeta: targetSummary };
}

export async function academicContext(db: SupabaseClient, userId: string, courseId: string | undefined, source: string, agenda = false) {
  const today = limaDate();
  const week = agenda ? weekWindow(today) : null;
  const owned = (table: string, fields: string) => db.from(table).select(fields).eq('user_id', userId);
  const tasksQuery = owned('adam_tasks', 'course_id,title,due,priority,status').neq('status', 'Completada');
  const eventsQuery = owned('adam_events', 'course_id,title,date,time').eq('type', 'Examen').gte('date', today);
  const calendarQuery = owned('adam_events', 'course_id,title,date,time,type');
  if (week) {
    tasksQuery.gte('due', week.start).lte('due', week.end);
    eventsQuery.lte('date', week.end);
    calendarQuery.gte('date', week.start).lte('date', week.end).in('type', ['Clase', 'Estudio']);
  }
  if (courseId) {
    tasksQuery.eq('course_id', courseId);
    eventsQuery.eq('course_id', courseId);
    calendarQuery.eq('course_id', courseId);
  }
  const catalog = (fields: string) => {
    const query = owned('adam_courses', fields);
    if (courseId) query.eq('id', courseId);
    return read<Course[]>(query.order('name').order('id').limit(100));
  };
  const [availableCourses, tasks, events, calendar] = await Promise.all([
    catalog('id,name,teacher,units,academic_class_id').catch((error: { code?: string; message?: string }) => {
      if (error?.code === '42703' && error?.message?.includes('academic_class_id')) return catalog('id,name,teacher,units');
      throw error;
    }),
    read<PendingTask[]>(tasksQuery.order('due').order('id').limit(20)),
    read<Exam[]>(eventsQuery.order('date').order('time').order('id').limit(15)),
    week ? read<CalendarEvent[]>(calendarQuery.order('date').order('time').order('id').limit(20)) : [],
  ]);
  if (courseId && !availableCourses.length) throw new InvalidInput('El curso seleccionado ya no está disponible. Abre otra consulta desde el asistente.');
  const normalized = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const question = normalized(source);
  const ranked = [...availableCourses].sort((a, b) => Number(question.includes(normalized(b.name))) - Number(question.includes(normalized(a.name))));
  const courses = ranked.slice(0, 14);
  const ids = courses.map(course => course.id);
  const explicitlyNamedCourses = availableCourses.filter(course => question.includes(normalized(course.name)));
  const gradeCourseIds = explicitlyNamedCourses.length ? explicitlyNamedCourses.map(course => course.id) : ids;
  const membership = new Map(courses.flatMap(course => course.academic_class_id ? [[course.academic_class_id, course.id] as const] : []));
  const [grades, outcomes, classTasks, classExams, attendance, recommendations] = ids.length ? await Promise.all([
    read<Grade[]>(db.from('adam_grades').select('id,course_id,title,score,weight,assessed_on').eq('user_id', userId).in('course_id', gradeCourseIds).order('assessed_on', { ascending: false }).order('id').limit(100)),
    read<Outcome[]>(db.rpc('adam_chat_outcomes', { course_ids: ids })),
    officialPosts('task', 20), officialPosts('exam', 15),
    membership.size ? read<Attendance[]>(db.rpc('adam_attendance_for_student').in('course_id', ids).limit(ids.length)) : [],
    membership.size ? read<Recommendation[]>(db.rpc('adam_recommendations_for_student').in('course_id', ids)
      .order('created_at', { ascending: false }).order('id').limit(10)).catch((error: { code?: string }) => {
        if (error?.code === 'PGRST202') return null;
        throw error;
      }) : [],
  ]) : [[], [], [], [], [], []];
  function officialPosts(kind: ClassPost['kind'], limit: number) {
    if (!membership.size) return [];
    const posts = db.from('adam_class_posts').select('academic_class_id,kind,title,due_on,starts_at')
      .in('academic_class_id', [...membership.keys()]).eq('kind', kind);
    if (week) posts.gte('due_on', week.start).lte('due_on', week.end);
    else if (kind === 'exam') posts.gte('due_on', today);
    return read<ClassPost[]>(posts.order('due_on').order('starts_at').order('id').limit(limit));
  }
  const evaluations = grades.map(grade => ({ ...grade, score: Number(grade.score), weight: Number(grade.weight) }));
  const scheduledTasks = classTasks.map(post => ({ course_id: membership.get(post.academic_class_id) ?? null,
    title: post.title, due: post.due_on, priority: 'Docente', status: 'Asignada' }));
  const scheduledExams = classExams.map(post => ({ course_id: membership.get(post.academic_class_id) ?? null,
    title: post.title, date: post.due_on, time: post.starts_at }));
  return { courses, grades: evaluations, facts: {
    fechaLocal: today, cursoSeleccionado: courseId ?? null,
    cursos: courses.map(course => ({ id: course.id, nombre: course.name, docente: course.teacher?.trim() || null,
      unidades: course.units.slice(0, 5).map(unit => unit.slice(0, 120)) })),
    tareasPendientes: [...tasks, ...scheduledTasks].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 20),
    proximosExamenes: [...events, ...scheduledExams].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))).slice(0, 15),
    recomendacionesDocentes: recommendations, calendario: calendar,
    evaluacionesRecientes: evaluations, asistencia: attendance.filter(row => row.sessions > 0),
    calculosVerificados: outcomes.map(summarizeOutcome), cursosOmitidosDelContexto: Math.max(0, availableCourses.length - courses.length),
  } };
}

export function modelAcademicEvidence(facts: Awaited<ReturnType<typeof academicContext>>['facts'], question: string) {
  const courses = rankRelevant(facts.cursos, question, course => course.nombre);
  const chosen = courses.slice(0, 6);
  const ids = new Set(chosen.map(course => course.id));
  const inScope = (row: { course_id: string | null }) => row.course_id === null || ids.has(row.course_id);
  return {
    fechaLocal: facts.fechaLocal,
    cursoSeleccionado: facts.cursoSeleccionado,
    cursos: chosen.map(course => ({ ...course, unidades: course.unidades.slice(0, 2) })),
    calculosVerificados: facts.calculosVerificados.filter(row => ids.has(row.courseId)),
    asistencia: facts.asistencia.filter(inScope),
    tareasPendientes: rankRelevant(facts.tareasPendientes.filter(inScope), question, task => task.title).slice(0, 5),
    proximosExamenes: rankRelevant(facts.proximosExamenes.filter(inScope), question, exam => exam.title).slice(0, 4),
    evaluacionesRecientes: rankRelevant(facts.evaluacionesRecientes.filter(inScope), question, grade => grade.title).slice(0, 5),
    recomendacionesDocentes: facts.recomendacionesDocentes === null ? null
      : rankRelevant(facts.recomendacionesDocentes.filter(inScope), question, row => row.advice)
        .slice(0, 3).map(row => ({ ...row, advice: row.advice.slice(0, 300) })),
    cursosOmitidosDelContexto: facts.cursosOmitidosDelContexto + Math.max(0, courses.length - chosen.length),
  };
}

export async function studentMemory(db: SupabaseClient, userId: string, includeNamed = false, question = '') {
  const saved = await read<{ study_context: string } | null>(db.from('adam_study_memory').select('study_context')
    .eq('user_id', userId).maybeSingle());
  if (includeNamed) {
    const { data, error } = await db.from('adam_memories').select('title,content').eq('user_id', userId).order('title').order('id').limit(120);
    if (error && error.code !== 'PGRST205') throw error;
    const relevant = rankRelevant(data || [], question, row => `${row.title} ${row.content}`).slice(0, 6);
    return [saved?.study_context, ...relevant.map(row => `${row.title}: ${row.content.slice(0, 400)}`)].filter(Boolean).join('\n') || null;
  }
  return saved?.study_context ?? null;
}

export async function conversationContext(db: SupabaseClient, userId: string, source: { thread_id: string; created_at: string; content?: string },
  includePrevious: boolean, permissions: ReadonlySet<ChatContextPermission> = new Set()) {
  const fields = 'role,content,created_at,ai_private,agent_execution';
  type SavedTurn = Turn & { created_at: string; ai_private: boolean; agent_execution?: { contextPermissions?: ChatContextPermission[] } };
  const usable = (turn: SavedTurn) => {
    if (!turn.ai_private) return true;
    const used = turn.agent_execution?.contextPermissions;
    return Boolean(used?.length && used.every(permission => permissions.has(permission)));
  };
  const same = db.from('adam_messages').select(fields).eq('user_id', userId).eq('thread_id', source.thread_id)
    .lt('created_at', source.created_at).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(10);
  if (!permissions.size) same.eq('ai_private', false);
  const older = includePrevious ? read<SavedTurn[]>(db.from('adam_messages').select(fields).eq('user_id', userId)
    .neq('thread_id', source.thread_id).lt('created_at', source.created_at).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(36)) : [];
  const [turns, other] = await Promise.all([read<SavedTurn[]>(same), older]);
  return {
    turns: turns.filter(usable).slice(0, 6).reverse().map(({ role, content }, index, recent) => ({
      role, content: content.slice(0, index >= recent.length - 2 ? 1000 : 380),
    })),
    memory: rankRelevant(other.filter(usable), source.content || '', turn => turn.content).slice(0, 6).sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map(({ role, content }) => ({ role, content: content.slice(0, 600) })),
  };
}
