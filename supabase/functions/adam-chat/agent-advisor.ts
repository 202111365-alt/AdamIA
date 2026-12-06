import type { CalendarEntry } from './agent-data.ts';
import { addLocalDays, type AcademicNeeds } from './agent-detector.ts';
import { availabilityQuestion, availabilityRanges } from '../../../src/academic/agent-request.ts';
import { record, rejectedDecision, type AgentModel } from './agent-inference.ts';

const days = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
export const availabilityInstructions = `${availabilityQuestion} Usa rangos en formato de 24 horas como lunes 18:00–20:00 o miércoles 16:30–18:00.`;

const minutes = (value: string) => {
  const [hour, minute] = value.split(':').map(Number);
  return hour >= 0 && hour <= 24 && minute >= 0 && minute < 60 && (hour < 24 || minute === 0)
    ? hour * 60 + minute : NaN;
};

export const clockTime = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
type Window = { date: string; start: number; end: number };
export const studyActivities = { practice: 'Repasar y practicar', recall: 'Practicar recuperación de conceptos',
  mock: 'Resolver un simulacro' } as const;
type Activity = keyof typeof studyActivities;
export type StudyBlock = Window & { courseId: string; courseName: string; activity?: Activity };

const advisorInstruction = 'Eres el orientador de AdamIA. Asigna un curso y una actividad por bloque en orden. Prioriza riesgo, fechas próximas y descensos del rendimiento. Usa practice o recall, o mock si el alias figura en mockCourses del bloque. Incluye el curso 1 si requireFirst es true. Devuelve solo el JSON assignments.';
const advisorSchema = (courseCount: number, count: number, includeMock: boolean) => ({
  type: 'object', additionalProperties: false, required: ['assignments'],
  properties: { assignments: { type: 'array', minItems: count, maxItems: count, items: {
    type: 'object', additionalProperties: false, required: ['course', 'activity'],
    properties: { course: { enum: Array.from({ length: courseCount }, (_, index) => index + 1) },
      activity: { enum: includeMock ? ['practice', 'recall', 'mock'] : ['practice', 'recall'] } },
  } } },
});

export function parseAvailability(question: string, today: string): Window[] {
  const dates = Array.from({ length: 7 }, (_, index) => addLocalDays(today, index + 1));
  const windows: Window[] = [];
  const excluded = /\b(?:no|excepto|salvo|menos|ocupad[oa]s?|indisponible|evita|bloquea|por ejemplo)\b|\b[ap]\.?\s*m\.?\b/;
  const clauses = question.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().split(/[;\n]|[.!?]\s+|\bpero\b/);
  for (const [, day, from, to] of clauses.filter(clause => !excluded.test(clause)).flatMap(clause => [...availabilityRanges(clause)])) {
    const date = dates.find(candidate => candidate === day || days[new Date(`${candidate}T00:00:00Z`).getUTCDay()] === day);
    const start = minutes(from);
    const end = minutes(to);
    if (date && end - start >= 25) windows.push({ date, start, end });
  }
  return windows.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start).slice(0, 14);
}

function prioritiesFor(needs: AcademicNeeds) {
  const selected = needs.courses.filter(course => course.score > 0);
  return selected.length ? selected : needs.courses;
}

export function findStudyBlocks(needs: AcademicNeeds, windows: Window[], calendar: CalendarEntry[]) {
  const priorities = prioritiesFor(needs);
  const blocks: StudyBlock[] = [];
  const busy = calendar.map(event => ({
    date: event.date, start: minutes(event.time) + Number(event.time.split(':')[2] ?? 0) / 60,
  }));
  if (busy.some(event => !Number.isFinite(event.start))) throw new Error('Horario registrado inválido');
  for (const window of windows) {
    if (!priorities.length || blocks.length === 4) break;
    if (blocks.some(block => block.date === window.date)) continue;
    const previousDate = addLocalDays(window.date, -1);
    const occupied = busy.flatMap(event => event.date === window.date ? [event.start]
      : event.date === previousDate && event.start > 1380 ? [event.start - 1440] : []).sort((a, b) => a - b);
    let start = window.start;
    let end = window.end;
    for (const event of occupied) {
      if (event >= window.end) break;
      if (Math.floor(event) - start >= 25) { end = Math.floor(event); break; }
      start = Math.max(start, Math.ceil(event + 60));
    }
    if (end - start < 25) continue;
    const ranked = [...priorities].sort((a, b) => {
      const imminent = (course: typeof a) => course.deadlines.some(due => due >= window.date) ? 1 : 0;
      const sessions = (course: typeof a) => blocks.filter(block => block.courseId === course.id).length;
      return (imminent(b) * 2 - sessions(b)) - (imminent(a) * 2 - sessions(a));
    });
    const course = ranked[0];
    blocks.push({ date: window.date, start, end: Math.min(start + 45, end), courseId: course.id, courseName: course.name });
  }
  return blocks;
}

function parseAssignments(value: unknown, mockCourses: number[][], courseCount: number, requireFirst: boolean) {
  if (!record(value) || Object.keys(value).length !== 1 || !Array.isArray(value.assignments) || value.assignments.length !== mockCourses.length) return null;
  const choices: { course: number; activity: Activity }[] = [];
  for (const [index, item] of (value.assignments as unknown[]).entries()) {
    if (!record(item) || Object.keys(item).length !== 2 || typeof item.course !== 'number' || !Number.isInteger(item.course)
      || item.course < 1 || item.course > courseCount) return null;
    const { course, activity } = item;
    if (activity !== 'practice' && activity !== 'recall' && !(activity === 'mock' && mockCourses[index].includes(course))) return null;
    choices.push({ course, activity });
  }
  return requireFirst && !choices.some(choice => choice.course === 1) ? null : choices;
}

export async function runAdvisor(needs: AcademicNeeds, blocks: StudyBlock[], model?: AgentModel) {
  if (!blocks.length || !model) return { blocks, attempts: [], selected: false };
  const courses = prioritiesFor(needs).slice(0, 5);
  const requireFirst = courses[0].difficult;
  const mockCourses = blocks.map(block => courses.flatMap((course, index) => needs.exams.some(exam => exam.course_id === course.id
    && (exam.date > block.date || (exam.date === block.date && exam.time && minutes(exam.time) >= block.end))) ? [index + 1] : []));
  const decision = await model(advisorInstruction, {
    requireFirst, count: blocks.length,
    courses: courses.map((course, index) => ({ course: index + 1, risk: course.difficult,
      ...(course.trend && { trend: Math.sign(course.trend.change) }) })),
    blocks: blocks.map((block, index) => ({ minutes: block.end - block.start,
      beforeDeadline: courses.flatMap((course, index) => course.deadlines.some(date => date >= block.date) ? [index + 1] : []),
      ...(mockCourses[index].length > 0 && { mockCourses: mockCourses[index] }) })),
  }, advisorSchema(courses.length, blocks.length, mockCourses.some(aliases => aliases.length > 0)),
  value => Boolean(parseAssignments(value, mockCourses, courses.length, requireFirst)));
  const assignments = parseAssignments(decision.output, mockCourses, courses.length, requireFirst);
  if (!assignments) return { blocks, attempts: rejectedDecision(decision.attempts), selected: false };
  return { blocks: blocks.map((block, index) => {
    const choice = assignments[index];
    const course = courses[choice.course - 1];
    return { ...block, courseId: course.id, courseName: course.name, activity: choice.activity };
  }), attempts: decision.attempts, selected: true };
}
export function adviseImprovement(needs: AcademicNeeds) {
  const course = needs.courses.find(item => item.difficult || item.deadlines.length) ?? needs.courses[0];
  if (!course) return 'Cuando tengas un curso registrado, puedo ayudarte a elegir qué practicar primero.';
  const next = course.deadlines[0];
  return [
    `Empieza por ${course.name}.`,
    course.outcome?.promedioEvaluado == null ? 'Pide al docente el temario y los criterios de la próxima evaluación.'
      : 'Revisa la evaluación más reciente, elige un error que se repita y resuelve dos ejercicios del mismo tema sin mirar la solución.',
    next ? `Haz esa práctica antes del pendiente registrado para el ${next}.`
      : 'Repite la práctica al día siguiente y lleva a clase o tutoría lo que siga sin salir.',
  ].join(' ');
}
