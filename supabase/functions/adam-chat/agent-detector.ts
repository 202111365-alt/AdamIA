import type { AcademicSnapshot } from './agent-data.ts';
import { gradeTrend } from '../../../src/academic/calculations.ts';

export function addLocalDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function detectAcademicNeeds(snapshot: AcademicSnapshot) {
  const end = addLocalDays(snapshot.fechaLocal, 7);
  const tasks = snapshot.tareasPendientes.filter(task => task.due <= end && task.status !== 'Completada');
  const exams = snapshot.proximosExamenes.filter(exam => exam.date >= snapshot.fechaLocal && exam.date <= end);
  const outcomes = new Map(snapshot.calculosVerificados.map(outcome => [outcome.courseId, outcome]));
  const attendance = new Map((snapshot.asistencia ?? []).map(record => [record.course_id, record]));
  const courses = snapshot.cursos.map(course => {
    const outcome = outcomes.get(course.id);
    const trend = gradeTrend(snapshot.evaluacionesRecientes.filter(grade => grade.course_id === course.id)
      .map(grade => ({ score: grade.score, weight: grade.weight, assessedOn: grade.assessed_on })));
    const average = outcome?.promedioEvaluado ?? null;
    const belowGoal = average !== null && outcome !== undefined && average < outcome.meta;
    const attendanceRecord = attendance.get(course.id);
    const frequentAbsences = attendanceRecord !== undefined
      && attendanceRecord.absences * 100 / attendanceRecord.sessions >= attendanceRecord.absence_threshold;
    const difficult = belowGoal || (average !== null && outcome?.alcanzable === false) || frequentAbsences;
    const deadlines = [
      ...tasks.filter(task => task.course_id === course.id).map(task => task.due),
      ...exams.filter(exam => exam.course_id === course.id).map(exam => exam.date),
    ].sort();
    return { id: course.id, name: course.nombre, outcome, difficult, deadlines, attendance: attendanceRecord, trend,
      score: Number(difficult) * 4 + Number(outcome?.alcanzable === false) * 2 + Number(deadlines.length > 0) * 3 + Number(trend !== null && trend.change < 0) };
  }).sort((a, b) => b.score - a.score || (a.deadlines[0] || '9999').localeCompare(b.deadlines[0] || '9999') || a.name.localeCompare(b.name));
  return { courses, tasks, exams, difficult: courses.filter(course => course.difficult).length,
    ungraded: courses.filter(course => course.outcome?.promedioEvaluado == null).length };
}

export type AcademicNeeds = ReturnType<typeof detectAcademicNeeds>;
