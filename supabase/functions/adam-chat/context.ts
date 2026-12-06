import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { InvalidInput } from './input.ts';
import type { Turn } from './provider.ts';
import { rankRelevant } from './relevance.ts';

export const limaDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());

type Course = { id: string; name: string; units: string[] };
type Grade = { id: string; course_id: string; title: string; score: number; weight: number };
type Outcome = { course_id: string; course_name: string; goal: number; weight: number; contribution: number };
type PendingTask = { course_id: string | null; title: string; due: string; priority: string; status: string };
type Exam = { course_id: string | null; title: string; date: string; time: string };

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
  const catalogQuery = owned('adam_courses', 'id,name,units');
  const tasksQuery = owned('adam_tasks', 'course_id,title,due,priority,status').neq('status', 'Completada');
  const eventsQuery = owned('adam_events', 'course_id,title,date,time').eq('type', 'Examen').gte('date', today);
  if (courseId) {
    catalogQuery.eq('id', courseId);
    tasksQuery.eq('course_id', courseId);
    eventsQuery.eq('course_id', courseId);
  }
  const [catalog, tasks, events] = await Promise.all([
    read<Course[]>(catalogQuery.order('name').order('id').limit(100)),
    read<PendingTask[]>(tasksQuery.order('due').order('id').limit(20)),
    read<Exam[]>(eventsQuery.order('date').order('time').order('id').limit(15)),
  ]);
  if (courseId && !catalog.length) throw new InvalidInput('El curso seleccionado ya no está disponible. Abre otra consulta desde el asistente.');
  const normalized = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const question = normalized(source);
  const ranked = [...catalog].sort((a, b) => Number(question.includes(normalized(b.name))) - Number(question.includes(normalized(a.name))));
  const courses = ranked.slice(0, 14);
  const ids = courses.map(course => course.id);
  const [grades, outcomes] = ids.length ? await Promise.all([
    read<Grade[]>(db.from('adam_grades').select('id,course_id,title,score,weight').eq('user_id', userId).in('course_id', ids).order('assessed_on', { ascending: false }).limit(40)),
    read<Outcome[]>(db.rpc('adam_chat_outcomes', { course_ids: ids })),
  ]) : [[], []];
  const evaluations = grades.map(grade => ({ ...grade, score: Number(grade.score), weight: Number(grade.weight) }));
  return { courses, grades: evaluations, facts: {
    fechaLocal: today, cursoSeleccionado: courseId ?? null,
    cursos: courses.map(course => ({ id: course.id, nombre: course.name, unidades: course.units.slice(0, 5).map(unit => unit.slice(0, 120)) })),
    tareasPendientes: tasks, proximosExamenes: events, evaluacionesRecientes: evaluations,
    calculosVerificados: outcomes.map(summarizeOutcome), cursosOmitidosDelContexto: Math.max(0, catalog.length - courses.length),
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
