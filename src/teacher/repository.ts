import { supabase } from '../supabase';
import { readPages, readResult } from '../supabase-data';
import { defaultRules, type CaseStatus, type RiskRules, type StudentRecord, type TeacherData } from './domain';

function db() { if (!supabase) throw new Error('Supabase no está configurado.'); return supabase; }
export async function loadTeacher(userId: string): Promise<TeacherData | null> {
  const membership = await db().from('adam_teachers').select('user_id').eq('user_id', userId).maybeSingle();
  if (membership.error) throw membership.error;
  if (!membership.data) return null;
  const [rules, records, alerts, followups] = await Promise.all([
    readResult<RiskRules | null>(db().from('adam_teacher_rules').select('min_grade,absence_percent,late_limit').eq('teacher_id', userId).maybeSingle()),
    readPages<StudentRecord>((from, to) => db().from('adam_teacher_records').select('*').eq('teacher_id', userId)
      .order('name').order('id').range(from, to)),
    readPages<TeacherData['alerts'][number]>((from, to) => db().from('adam_teacher_alerts').select('*').eq('teacher_id', userId)
      .order('updated_at', { ascending: false }).order('id').range(from, to)),
    readPages<TeacherData['followups'][number]>((from, to) => db().from('adam_teacher_followups').select('*').eq('teacher_id', userId)
      .order('created_at', { ascending: false }).order('id').range(from, to)),
  ]);
  return { rules: rules ?? { ...defaultRules }, records, alerts, followups };
}

export async function findTeacherStudents(teacherId: string, courses: readonly string[], nameOrEmail: string, signal: AbortSignal) {
  const pattern = `%${nameOrEmail.replace(/[\\%_]/g, '\\$&')}%`;
  const matches = await Promise.all((['name', 'email', 'display_email'] as const).map(column =>
    readPages<{ id: string }>((from, to) => db().from('adam_teacher_records').select('id')
      .eq('teacher_id', teacherId).in('course', courses).ilike(column, pattern).order('id').range(from, to).abortSignal(signal)),
  ));
  return new Set(matches.flat().map(row => row.id));
}
export async function saveTeacherRecord(record: StudentRecord) {
  const { error } = await db().from('adam_teacher_records').upsert(record);
  if (error) throw error;
}
export async function saveTeacherRules(teacherId: string, rules: RiskRules) {
  const { error } = await db().from('adam_teacher_rules').upsert({ teacher_id: teacherId, ...rules });
  if (error) throw error;
}
export async function saveTeacherFollowup(alertId: string, comment: string, action: string, dueOn: string | null, status: CaseStatus) {
  const { error } = await db().rpc('adam_teacher_add_followup', {
    requested_alert: alertId, comment_text: comment, action_text: action, due_date: dueOn, next_status: status,
  });
  if (error) throw error;
}

export const teacherRepository = {
  load: loadTeacher,
  saveRecord: saveTeacherRecord,
  saveRules: saveTeacherRules,
  saveFollowup: saveTeacherFollowup,
};
