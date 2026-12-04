import type { CalendarEntry } from './agent-data.ts';
import { addLocalDays, type AcademicNeeds } from './agent-detector.ts';
import { availabilityRanges } from '../../../src/academic/agent-request.ts';

const days = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
export const availabilityQuestion = '¿Qué días y horas tienes disponibles para estudiar durante los próximos siete días?';
export const availabilityInstructions = `${availabilityQuestion} Escríbelo en formato de 24 horas, por ejemplo: lunes 18:00–20:00, miércoles 16:30–18:00.`;

const minutes = (value: string) => {
  const [hour, minute] = value.split(':').map(Number);
  return hour >= 0 && hour <= 24 && minute >= 0 && minute < 60 && (hour < 24 || minute === 0)
    ? hour * 60 + minute : NaN;
};

export const clockTime = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
type Window = { date: string; start: number; end: number };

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

export function findStudyBlocks(needs: AcademicNeeds, windows: Window[], calendar: CalendarEntry[]) {
  const selected = needs.courses.filter(course => course.score > 0);
  const priorities = selected.length ? selected : needs.courses;
  const blocks: (Window & { courseId: string; courseName: string })[] = [];
  const busy = calendar.map(event => ({ date: event.date, start: minutes(event.time) }));
  if (busy.some(event => !Number.isFinite(event.start))) throw new Error('Horario registrado inválido');
  for (const window of windows) {
    if (!priorities.length || blocks.length === 4) break;
    if (blocks.some(block => block.date === window.date)) continue;
    const occupied = busy.filter(event => event.date === window.date).sort((a, b) => a.start - b.start);
    let start = window.start;
    let end = window.end;
    for (const event of occupied) {
      if (event.start >= window.end) break;
      if (event.start - start >= 25) { end = event.start; break; }
      start = Math.max(start, event.start + 60);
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
