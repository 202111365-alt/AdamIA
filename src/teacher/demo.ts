import { defaultRules, reconcileAlerts, type TeacherData } from './domain.ts';

export const demoEmail = 'profesor.demo@adamia.test';
export const demoPassword = 'AdamIA-Demo2026!';
const dataKey = 'adamia.teacher.demo.data.v1';
const catalogKey = 'adamia.teacher.demo.catalog.version';
const sessionKey = 'adamia.teacher.demo.session.v1';
export const demoSignedIn = () => sessionStorage.getItem(sessionKey) === 'active';
export function signInDemo(email: string, password: string) {
  if (email.trim().toLowerCase() !== demoEmail || password !== demoPassword) return false;
  sessionStorage.setItem(sessionKey, 'active');
  return true;
}
export const signOutDemo = () => sessionStorage.removeItem(sessionKey);

function seedDemo(): TeacherData {
  const now = new Date().toISOString();
  const students: [string, string, number | null, number, number][] = [
    ['Lucía Torres', 'Estadística y Probabilidades', 8.5, 4, 2],
    ['Mateo Vargas', 'Estadística y Probabilidades', 14, 1, 4],
    ['Camila Rojas', 'Estadística y Probabilidades', 17, 0, 1],
    ['Diego Salazar', 'Matemática 1', 9, 1, 1],
    ['Valeria Medina', 'Matemática 1', 10, 5, 3],
    ['Sebastián Paredes', 'Matemática 1', null, 0, 0],
    ['Ana Fernández', 'Arquitectura y Evolución de Software', 16, 0, 1],
    ['Gabriel Castro', 'Arquitectura y Evolución de Software', 12, 1, 0],
    ['Mariana López', 'Arquitectura y Evolución de Software', 9, 2, 3],
  ];
  const data = reconcileAlerts({ rules: { ...defaultRules }, records: students.map(([name, course, grade, absences, late], i) => ({
    id: `demo-student-${i}`, teacher_id: 'demo-teacher', name, course, grade, absences, late, sessions: 12,
    email: `estudiante.demo${i + 1}@urp.edu.pe`, updated_at: now,
  })), alerts: [], followups: [] }, now);
  const alert = data.alerts.find(item => item.record_id === 'demo-student-3')!;
  alert.status = 'en_seguimiento';
  data.followups.push({ id: crypto.randomUUID(), alert_id: alert.id, teacher_id: 'demo-teacher',
    comment: 'El estudiante necesita reforzar los ejercicios de integración.', action: 'Tutoría semanal y práctica guiada con revisión el viernes.',
    due_on: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10), status: 'en_seguimiento', created_at: now });
  return data;
}
export function upgradeDemoCatalog(data: TeacherData): TeacherData {
  const records = data.records.map(record => record.course.trim().toLowerCase() === 'cálculo ii' ? { ...record, course: 'Matemática 1' } : record);
  const newCourse = 'Arquitectura y Evolución de Software';
  if (!records.some(record => record.course.trim().toLowerCase() === newCourse.toLowerCase())) {
    const additions = seedDemo().records.filter(record => record.course === newCourse && !records.some(existing => existing.id === record.id));
    records.push(...additions);
  }
  return reconcileAlerts({ ...data, records });
}
export function readDemo(): TeacherData {
  const saved = localStorage.getItem(dataKey);
  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (Array.isArray(data.records) && Array.isArray(data.alerts) && Array.isArray(data.followups) && data.rules) {
        if (localStorage.getItem(catalogKey) === '2') return data;
        const upgraded = upgradeDemoCatalog(data);
        writeDemo(upgraded);
        return upgraded;
      }
    } catch { /* Restore demo fixtures only. */ }
  }
  return resetDemo();
}
export function writeDemo(data: TeacherData) { localStorage.setItem(dataKey, JSON.stringify(data)); localStorage.setItem(catalogKey, '2'); }
export function resetDemo() { const data = seedDemo(); writeDemo(data); return data; }
