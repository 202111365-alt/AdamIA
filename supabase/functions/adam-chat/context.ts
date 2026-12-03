import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import type { Turn } from './provider.ts';

export const limaDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());

type Course = { id: string; name: string; units: string[] };
type Grade = { id: string; course_id: string; title: string; score: number; weight: number };
type Outcome = { course_id: string; course_name: string; goal: number; weight: number; contribution: number };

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
  return { curso: row.course_name, courseId: row.course_id, meta: goal, pesoEvaluado: weight, pesoPendiente: remaining,
    aporteSobre20: round(contribution), promedioEvaluado: weight ? round(contribution * 100 / weight) : null,
    notaFinal: remaining ? null : round(contribution), notaMinimaEnPesoPendiente: needed === null ? null : Math.ceil((needed - 1e-9) * 100) / 100,
    alcanzable: needed === null ? contribution >= goal : needed <= 20 + 1e-9 };
}

export async function academicContext(db: SupabaseClient, userId: string, courseHint: unknown, source: string) {
  const [catalog, tasks, events] = await Promise.all([
    read<Course[]>(db.from('adam_courses').select('id,name,units').eq('user_id', userId).order('name').limit(100)),
    read(db.from('adam_tasks').select('course_id,title,due,priority,status').eq('user_id', userId).neq('status', 'Completada').order('due').limit(20)),
    read(db.from('adam_events').select('course_id,title,date,time').eq('user_id', userId).eq('type', 'Examen').gte('date', limaDate()).order('date').order('time').limit(15)),
  ]);
  const normalized = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const question = normalized(source);
  const ranked = [...catalog].sort((a, b) => Number(b.id === courseHint) - Number(a.id === courseHint)
    || Number(question.includes(normalized(b.name))) - Number(question.includes(normalized(a.name))));
  const courses = ranked.slice(0, 14);
  const ids = courses.map(course => course.id);
  const [grades, outcomes] = ids.length ? await Promise.all([
    read<Grade[]>(db.from('adam_grades').select('id,course_id,title,score,weight').eq('user_id', userId).in('course_id', ids).order('assessed_on', { ascending: false }).limit(40)),
    read<Outcome[]>(db.rpc('adam_chat_outcomes', { course_ids: ids })),
  ]) : [[], []];
  const evaluations = grades.map(grade => ({ ...grade, score: Number(grade.score), weight: Number(grade.weight) }));
  return { courses, grades: evaluations, facts: {
    fechaLocal: limaDate(), cursos: courses.map(course => ({ id: course.id, nombre: course.name, unidades: course.units.slice(0, 5).map(unit => unit.slice(0, 120)) })),
    tareasPendientes: tasks, proximosExamenes: events, evaluacionesRecientes: evaluations,
    calculosVerificados: outcomes.map(summarizeOutcome), cursosOmitidosDelContexto: Math.max(0, catalog.length - courses.length),
  } };
}

export async function conversationContext(db: SupabaseClient, userId: string, source: { thread_id: string; created_at: string }, includePrivate: boolean, includePrevious: boolean) {
  const same = db.from('adam_messages').select('role,content').eq('user_id', userId).eq('thread_id', source.thread_id)
    .lt('created_at', source.created_at).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(10);
  if (!includePrivate) same.eq('ai_private', false);
  const older = includePrevious ? read<Turn[]>(db.from('adam_messages').select('role,content').eq('user_id', userId)
    .neq('thread_id', source.thread_id).lt('created_at', source.created_at).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(6)) : [];
  const [turns, other] = await Promise.all([read<Turn[]>(same), older]);
  return {
    turns: turns.reverse().map(turn => ({ ...turn, content: turn.content.slice(0, 1100) })),
    memory: other.reverse().map(turn => ({ ...turn, content: turn.content.slice(0, 600) })),
  };
}
