import { supabase } from '../supabase';
import { defaultRules, type CaseStatus, type RiskRules, type StudentRecord, type TeacherData } from './domain';

function db() { if (!supabase) throw new Error('Supabase no está configurado.'); return supabase; }
export async function loadTeacher(userId: string): Promise<TeacherData | null> {
  const membership = await db().from('adam_teachers').select('user_id').eq('user_id', userId).maybeSingle();
  if (membership.error) throw membership.error;
  if (!membership.data) return null;
  const results = await Promise.all([
    db().from('adam_teacher_rules').select('min_grade,absence_percent,late_limit').maybeSingle(),
    db().from('adam_teacher_records').select('*').order('name'),
    db().from('adam_teacher_alerts').select('*').order('updated_at', { ascending: false }),
    db().from('adam_teacher_followups').select('*').order('created_at', { ascending: false }),
  ]);
  for (const result of results) if (result.error) throw result.error;
  return { rules: results[0].data as RiskRules || { ...defaultRules }, records: results[1].data as unknown as StudentRecord[] || [],
    alerts: results[2].data as unknown as TeacherData['alerts'] || [], followups: results[3].data as unknown as TeacherData['followups'] || [] };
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
