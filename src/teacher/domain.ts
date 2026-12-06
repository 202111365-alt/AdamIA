export type Risk = 'alto' | 'medio' | 'bajo';
export type CaseStatus = 'pendiente' | 'en_seguimiento' | 'resuelto';
export interface RiskRules { min_grade: number; absence_percent: number; late_limit: number }
export interface StudentRecord {
  id: string; teacher_id: string; name: string; email: string; course: string;
  display_email?: string | null;
  academic_class_id?: string | null;
  grade: number | null; sessions: number; absences: number; late: number; updated_at: string;
}
export interface TeacherAlert {
  id: string; record_id: string; teacher_id: string; level: Risk; reasons: string[];
  status: CaseStatus; created_at: string; updated_at: string;
}
export interface FollowUp {
  id: string; alert_id: string; teacher_id: string; comment: string; action: string;
  due_on: string | null; status: CaseStatus; created_at: string;
}
export interface TeacherData { rules: RiskRules; records: StudentRecord[]; alerts: TeacherAlert[]; followups: FollowUp[] }
export const defaultRules: RiskRules = { min_grade: 11, absence_percent: 30, late_limit: 3 };
export const statusLabels: Record<CaseStatus, string> = { pendiente: 'Pendiente', en_seguimiento: 'En seguimiento', resuelto: 'Resuelto' };

export const courseKey = (name: string) => name.trim().toLowerCase();
export const rosterEmail = (record: Pick<StudentRecord, 'email' | 'display_email'>) => record.display_email ?? record.email;
export const isSyntheticRoster = (email: string) => /^adamia\.fixture\.[0-9a-f]{31,33}@urp\.edu\.pe$/i.test(email);
export const courseHref = (root: string, name: string) => `${root}/cursos/${encodeURIComponent(courseKey(name))}`;
export const studentHref = (root: string, record: { id: string; course: string }) => `${courseHref(root, record.course)}/estudiantes/${encodeURIComponent(record.id)}`;

export function dataForCourse(data: TeacherData, key: string): TeacherData {
  return dataForRecords(data, data.records.filter(record => courseKey(record.course) === key));
}

export function dataForRecords(data: TeacherData, records: StudentRecord[]): TeacherData {
  const recordIds = new Set(records.map(record => record.id));
  const alerts = data.alerts.filter(alert => recordIds.has(alert.record_id));
  const alertIds = new Set(alerts.map(alert => alert.id));
  return { ...data, records, alerts, followups: data.followups.filter(entry => alertIds.has(entry.alert_id)) };
}

export function summarizeCourses(data: TeacherData) {
  const names = new Map<string, string>();
  for (const record of data.records) if (!names.has(courseKey(record.course))) names.set(courseKey(record.course), record.course.trim());
  return [...names].map(([key, name]) => {
    const course = dataForCourse(data, key);
    const grades = course.records.flatMap(record => record.grade === null ? [] : [record.grade]);
    return { key, name, students: course.records.length,
      activeAlerts: course.alerts.filter(alert => alert.status !== 'resuelto').length,
      atRisk: course.records.filter(record => analyzeRisk(record, data.rules).level !== 'bajo').length,
      average: grades.length ? grades.reduce((sum, grade) => sum + grade, 0) / grades.length : null };
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function analyzeRisk(record: Pick<StudentRecord, 'grade' | 'sessions' | 'absences' | 'late'>, rules: RiskRules) {
  const reasons: string[] = [];
  if (record.grade !== null && record.grade < rules.min_grade) reasons.push('Nota por debajo del mínimo');
  if (record.sessions > 0 && record.absences * 100 / record.sessions >= rules.absence_percent) reasons.push('Porcentaje de faltas elevado');
  if (record.late >= rules.late_limit) reasons.push('Tardanzas recurrentes');
  const level: Risk = reasons.length >= 2 ? 'alto' : reasons.length === 1 ? 'medio' : 'bajo';
  return { level, reasons };
}

export function validateRules(rules: RiskRules) {
  if (!Number.isFinite(rules.min_grade) || rules.min_grade < 0 || rules.min_grade > 20
    || !Number.isFinite(rules.absence_percent) || rules.absence_percent <= 0 || rules.absence_percent > 100
    || !Number.isInteger(rules.late_limit) || rules.late_limit < 1 || rules.late_limit > 100) {
    throw new Error('Revisa los parámetros: nota de 0 a 20, faltas mayores a 0 y hasta 100 %, tardanzas de 1 a 100.');
  }
}

export function validateRecord(record: Omit<StudentRecord, 'id' | 'teacher_id' | 'updated_at'>) {
  if (!record.name.trim() || record.name.trim().length > 120 || !record.course.trim() || record.course.trim().length > 120
    || !/^[^@\s]+@urp\.edu\.pe$/i.test(record.email) || record.email.length > 254) throw new Error('Completa el nombre, curso y correo institucional @urp.edu.pe.');
  if (record.grade !== null && (!Number.isFinite(record.grade) || record.grade < 0 || record.grade > 20)) throw new Error('La nota debe estar entre 0 y 20, o quedar vacía si aún no hay evaluación.');
  if ([record.sessions, record.absences, record.late].some(n => !Number.isInteger(n) || n < 0 || n > 1000)
    || record.absences + record.late > record.sessions) throw new Error('Las faltas y tardanzas deben ser enteros y su suma no debe superar las clases dictadas.');
}

// Demo-only reducer. Production alerts are calculated by PostgreSQL, never trusted from the browser.
export function reconcileAlerts(data: TeacherData, now = new Date().toISOString()): TeacherData {
  const alerts = [...data.alerts];
  for (const record of data.records) {
    const risk = analyzeRisk(record, data.rules);
    const index = alerts.findIndex(alert => alert.record_id === record.id);
    if (index < 0) {
      if (risk.level !== 'bajo') alerts.push({ id: crypto.randomUUID(), teacher_id: record.teacher_id, record_id: record.id,
        ...risk, status: 'pendiente', created_at: now, updated_at: now });
    } else {
      const previous = alerts[index];
      const changed = previous.level !== risk.level || JSON.stringify(previous.reasons) !== JSON.stringify(risk.reasons);
      if (changed) alerts[index] = { ...previous, ...risk, status: risk.level === 'bajo' ? 'resuelto' : 'pendiente', updated_at: now };
    }
  }
  return { ...data, alerts };
}
