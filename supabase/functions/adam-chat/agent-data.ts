import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { academicContext, read } from './context.ts';

export type AcademicSnapshot = Awaited<ReturnType<typeof academicContext>>['facts'];
export type CalendarEntry = { date: string; time: string };

export interface AcademicDataPort {
  snapshot(request: { courseId?: string; question: string }): Promise<AcademicSnapshot>;
  calendar(start: string, end: string): Promise<CalendarEntry[]>;
}

export function academicDataPort(db: SupabaseClient, owner: string): AcademicDataPort {
  return {
    async snapshot({ courseId, question }) {
      return (await academicContext(db, owner, courseId, question)).facts;
    },
    calendar(start, end) {
      return read<CalendarEntry[]>(db.from('adam_events').select('date,time').eq('user_id', owner)
        .gte('date', start).lte('date', end).order('date').order('time').order('id').limit(501));
    },
  };
}

export async function collectAcademicData(port: AcademicDataPort, request: { courseId?: string; question: string }) {
  const snapshot = await port.snapshot(request);
  const ids = new Set(snapshot.cursos.map(course => course.id));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.fechaLocal) || ids.size !== snapshot.cursos.length
      || snapshot.calculosVerificados.some(outcome => !ids.has(outcome.courseId) || !Number.isFinite(outcome.meta)
        || !Number.isFinite(outcome.pesoEvaluado) || (outcome.promedioEvaluado !== null && !Number.isFinite(outcome.promedioEvaluado)))) {
    throw new Error('Datos académicos inconsistentes');
  }
  return snapshot;
}
