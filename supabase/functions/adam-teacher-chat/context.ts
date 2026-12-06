import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { defaultRules, type TeacherData } from '../../../src/teacher/domain.ts';

export async function teacherContext(db: SupabaseClient, teacherId: string): Promise<TeacherData> {
  async function rows(table: string, fields: string) {
    const collected: unknown[] = [];
    for (let offset = 0; offset < 10000; offset += 500) {
      const { data, error } = await db.from(table).select(fields).eq('teacher_id', teacherId).order('id').range(offset, offset + 499);
      if (error) throw error;
      collected.push(...data || []);
      if (!data || data.length < 500) return collected;
    }
    throw new Error('Contexto demasiado extenso para una consulta.');
  }
  const [rules, records, alerts, followups] = await Promise.all([
    db.from('adam_teacher_rules').select('min_grade,absence_percent,late_limit').eq('teacher_id', teacherId).maybeSingle(),
    rows('adam_teacher_records', 'id,teacher_id,name,email,course,grade,sessions,absences,late,updated_at'),
    rows('adam_teacher_alerts', 'id,record_id,teacher_id,level,reasons,status,created_at,updated_at'),
    rows('adam_teacher_followups', 'id,alert_id,teacher_id,comment,action,due_on,status,created_at'),
  ]);
  if (rules.error) throw rules.error;
  return { rules: rules.data || { ...defaultRules }, records, alerts, followups } as TeacherData;
}
