const days = 'domingo|lunes|martes|miercoles|jueves|viernes|sabado';
const range = new RegExp(`\\b(${days}|\\d{4}-\\d{2}-\\d{2})\\s*(?:de\\s+|:\\s*)?(\\d{1,2}:\\d{2})\\s*(?:[-–—]|a|hasta)\\s*(\\d{1,2}:\\d{2})(?![\\d:])`, 'g');
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const dayReply = new RegExp(`^(?:(?:el|los)\\s+)?(?:${days}|hoy|manana)\\b`);
const mutation = /\b(?:crea|agrega|elimina|borra|actualiza|modifica|cambia|completa|mueve|registra)\w*\s+(?:(?:el|la|las|los|un|una|mis?)\s+)?(?:cursos?|tareas?|eventos?|recordatorios?|recursos?|notas?)\b/;
export const availabilityQuestion = '¿Qué días y horas tienes disponibles para estudiar durante los próximos siete días?';
export type AcademicAgentMode = 'diagnosis' | 'guidance' | 'plan';

export function academicIntent(question: string): AcademicAgentMode | null {
  const text = normalize(question);
  const requested = /\b(?:crea|prepara|arma|elabora|disena|genera|organiza|planifica|quiero|necesito)\w*\b/;
  const schedule = /\b(?:plan(?: de)?|horario(?: de)?|agenda(?: de)?)\s+(?:mi\s+)?(?:estudio|estudiar)\b/;
  const personal = /\b(?:mis?|para mi|rendimiento|disponibilidad|horario|calificaciones|cursos?|tareas?|examenes?)\b/;
  if ((requested.test(text) && schedule.test(text) && (personal.test(text) || text.trim().replace(/[.!?]+$/, '') === 'crea un plan de estudio'))
      || /\b(?:mi )?disponibilidad para (?:el )?plan\b/.test(text)) return 'plan';
  if (!mutation.test(text) && /\b(?:como (?:puedo |podria )?(?:mejor\w*|sub\w*)|que (?:puedo |deberia )?hacer para (?:mejorar|subir)|consejos para mejorar)\b/.test(text)
      && /\b(?:mi|mis)\b.*\b(?:rendimiento|notas|promedio|calificaciones|cursos)\b/.test(text)) return 'guidance';
  if (!mutation.test(text) && /\b(?:analiza|identifica|detecta|revisa)\w*\b/.test(text)
      && (/\b(?:mis notas|mis calificaciones|mis cursos|mi rendimiento)\b/.test(text)
        || (/\b(?:riesgo|dificultades)\b/.test(text) && /\b(?:cursos?|notas?|calificaciones?|rendimiento|academico)\b/.test(text)))) return 'diagnosis';
  return null;
}

export function availabilityRanges(question: string) {
  return normalize(question).matchAll(range);
}

export function isAvailabilityReply(question: string) {
  const text = normalize(question).trim();
  return !mutation.test(text) && (!availabilityRanges(text).next().done || dayReply.test(text)
    || /\b(?:puedo estudiar|tengo tiempo|estoy libre|mi disponibilidad)\b/.test(text));
}
