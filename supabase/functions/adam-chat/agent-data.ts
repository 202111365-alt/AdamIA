import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { academicContext, read } from './context.ts';

export type AcademicSnapshot = Awaited<ReturnType<typeof academicContext>>['facts'];
export type CalendarEntry = { date: string; time: string };

type SnapshotRequest = { courseId?: string; question: string; agenda?: boolean };

export interface AcademicDataPort {
  snapshot(request: SnapshotRequest): Promise<AcademicSnapshot>;
  calendar(start: string, end: string): Promise<CalendarEntry[]>;
}

export function academicDataPort(db: SupabaseClient, owner: string): AcademicDataPort {
  return {
    async snapshot({ courseId, question, agenda }) {
      return (await academicContext(db, owner, courseId, question, agenda)).facts;
    },
    async calendar(start, end) {
      const [personal, official] = await Promise.all([
        read<CalendarEntry[]>(db.from('adam_events').select('date,time').eq('user_id', owner)
          .gte('date', start).lte('date', end).order('date').order('time').order('id').limit(501)),
        db.rpc('adam_student_exam_calendar', { first_day: start, last_day: end }).order('event_date').order('event_time').limit(501),
      ]);
      if (official.error && official.error.code !== 'PGRST202') throw official.error;
      const exams = (official.data ?? []) as { event_date: string; event_time: string }[];
      return [...personal, ...exams.map(exam => ({ date: exam.event_date, time: exam.event_time }))].slice(0, 501);
    },
  };
}

export async function collectAcademicData(port: AcademicDataPort, request: SnapshotRequest) {
  const snapshot = await port.snapshot(request);
  const ids = new Set(snapshot.cursos.map(course => course.id));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.fechaLocal) || ids.size !== snapshot.cursos.length
      || snapshot.calculosVerificados.some(outcome => !ids.has(outcome.courseId) || !Number.isFinite(outcome.meta)
        || !Number.isFinite(outcome.pesoEvaluado) || (outcome.promedioEvaluado !== null && !Number.isFinite(outcome.promedioEvaluado)))) {
    throw new Error('Datos académicos inconsistentes');
  }
  return snapshot;
}
