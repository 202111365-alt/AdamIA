import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { InvalidInput } from './input.ts';
import type { Turn } from './provider.ts';
import { rankRelevant } from './relevance.ts';

export const limaDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());

type Course = { id: string; name: string; units: string[]; academic_class_id?: string | null };
type Grade = { id: string; course_id: string; title: string; score: number; weight: number; assessed_on?: string };
type Outcome = { course_id: string; course_name: string; goal: number; weight: number; contribution: number };
type PendingTask = { course_id: string | null; title: string; due: string; priority: string; status: string };
type Exam = { course_id: string | null; title: string; date: string; time: string };
type ClassPost = { academic_class_id: string; kind: 'task' | 'exam'; title: string; due_on: string; starts_at: string | null };
type Attendance = { course_id: string; sessions: number; absences: number; late: number; absence_threshold: number };

export async function read<T>(query: PromiseLike<{ data: unknown; error: unknown }>) {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

export function summarizeOutcome(row: Outcome) {
  const goal = Number(row.goal);
  const weight = Number(row.weight);
  const contribution = Number(row.contribution);
  const remaining = Math.max(0, Math.round((100 - weight) * 100) / 100);
  const needed = remaining ? Math.max(0, (goal - contribution) * 100 / remaining) : null;
  const round = (value: number) => Math.round(value * 100) / 100;
  const minimum = needed === null ? null : Math.ceil((needed - 1e-9) * 100) / 100;
  const reachable = needed === null ? contribution >= goal : needed <= 20 + 1e-9;
  const targetSummary = minimum === null
    ? `Nota final: ${round(contribution)}/20 con el 100 % de peso evaluado. Meta de ${goal}/20 ${reachable ? 'alcanzada' : 'sin alcanzar'}.`
    : `Nota mínima necesaria: ${minimum}/20 de promedio en el ${remaining} % de peso pendiente para llegar a ${goal}/20.${reachable ? '' : ' La meta supera el máximo de 20/20.'}`;
  return { curso: row.course_name, courseId: row.course_id, meta: goal, pesoEvaluado: weight, pesoPendiente: remaining,
    aporteSobre20: round(contribution), promedioEvaluado: weight ? round(contribution * 100 / weight) : null,
    notaFinal: remaining ? null : round(contribution), notaMinimaEnPesoPendiente: minimum, alcanzable: reachable, resumenMeta: targetSummary };
}

export async function academicContext(db: SupabaseClient, userId: string, courseId: string | undefined, source: string) {
  const today = limaDate();
  const owned = (table: string, fields: string) => db.from(table).select(fields).eq('user_id', userId);
  const tasksQuery = owned('adam_tasks', 'course_id,title,due,priority,status').neq('status', 'Completada');
  const eventsQuery = owned('adam_events', 'course_id,title,date,time').eq('type', 'Examen').gte('date', today);
  if (courseId) {
    tasksQuery.eq('course_id', courseId);
    eventsQuery.eq('course_id', courseId);
  }
  const catalog = (fields: string) => {
    const query = owned('adam_courses', fields);
    if (courseId) query.eq('id', courseId);
    return read<Course[]>(query.order('name').order('id').limit(100));
  };
  const [availableCourses, tasks, events] = await Promise.all([
    catalog('id,name,units,academic_class_id').catch(error => {
      if (error?.code === '42703' && error?.message?.includes('academic_class_id')) return catalog('id,name,units');
      throw error;
    }),
    read<PendingTask[]>(tasksQuery.order('due').order('id').limit(20)),
    read<Exam[]>(eventsQuery.order('date').order('time').order('id').limit(15)),
  ]);
  if (courseId && !availableCourses.length) throw new InvalidInput('El curso seleccionado ya no está disponible. Abre otra consulta desde el asistente.');
  const normalized = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const question = normalized(source);
  const ranked = [...availableCourses].sort((a, b) => Number(question.includes(normalized(b.name))) - Number(question.includes(normalized(a.name))));
  const courses = ranked.slice(0, 14);
  const ids = courses.map(course => course.id);
  const membership = new Map(courses.flatMap(course => course.academic_class_id ? [[course.academic_class_id, course.id] as const] : []));
  const [grades, outcomes, classTasks, classExams, attendance] = ids.length ? await Promise.all([
    read<Grade[]>(db.from('adam_grades').select('id,course_id,title,score,weight,assessed_on').eq('user_id', userId).in('course_id', ids).order('assessed_on', { ascending: false }).order('id').limit(40)),
    read<Outcome[]>(db.rpc('adam_chat_outcomes', { course_ids: ids })),
    officialPosts('task', 20), officialPosts('exam', 15),
    membership.size ? read<Attendance[]>(db.rpc('adam_attendance_for_student').in('course_id', ids).limit(ids.length)) : [],
  ]) : [[], [], [], [], []];
  function officialPosts(kind: ClassPost['kind'], limit: number) {
    if (!membership.size) return [];
    const posts = db.from('adam_class_posts').select('academic_class_id,kind,title,due_on,starts_at')
      .in('academic_class_id', [...membership.keys()]).eq('kind', kind);
    if (kind === 'exam') posts.gte('due_on', today);
    return read<ClassPost[]>(posts.order('due_on').order('starts_at').order('id').limit(limit));
  }
  const evaluations = grades.map(grade => ({ ...grade, score: Number(grade.score), weight: Number(grade.weight) }));
  const scheduledTasks = classTasks.map(post => ({ course_id: membership.get(post.academic_class_id) ?? null,
    title: post.title, due: post.due_on, priority: 'Docente', status: 'Asignada' }));
  const scheduledExams = classExams.map(post => ({ course_id: membership.get(post.academic_class_id) ?? null,
    title: post.title, date: post.due_on, time: post.starts_at ?? '00:00' }));
  return { courses, grades: evaluations, facts: {
    fechaLocal: today, cursoSeleccionado: courseId ?? null,
    cursos: courses.map(course => ({ id: course.id, nombre: course.name, unidades: course.units.slice(0, 5).map(unit => unit.slice(0, 120)) })),
    tareasPendientes: [...tasks, ...scheduledTasks].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 20),
    proximosExamenes: [...events, ...scheduledExams].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 15),
    evaluacionesRecientes: evaluations, asistencia: attendance.filter(row => row.sessions > 0),
    calculosVerificados: outcomes.map(summarizeOutcome), cursosOmitidosDelContexto: Math.max(0, availableCourses.length - courses.length),
  } };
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

export async function conversationContext(db: SupabaseClient, userId: string, source: { thread_id: string; created_at: string; content?: string }, includePrivate: boolean, includePrevious: boolean) {
  const same = db.from('adam_messages').select('role,content').eq('user_id', userId).eq('thread_id', source.thread_id)
    .lt('created_at', source.created_at).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(10);
  if (!includePrivate) same.eq('ai_private', false);
  const older = includePrevious ? read<(Turn & { created_at: string })[]>(db.from('adam_messages').select('role,content,created_at').eq('user_id', userId)
    .neq('thread_id', source.thread_id).lt('created_at', source.created_at).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(36)) : [];
  const [turns, other] = await Promise.all([read<Turn[]>(same), older]);
  return {
    turns: turns.reverse().map(turn => ({ ...turn, content: turn.content.slice(0, 1100) })),
    memory: rankRelevant(other, source.content || '', turn => turn.content).slice(0, 6).sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map(({ role, content }) => ({ role, content: content.slice(0, 600) })),
  };
}
