const days = 'domingo|lunes|martes|miercoles|jueves|viernes|sabado';
const range = new RegExp(`\\b(${days}|\\d{4}-\\d{2}-\\d{2})\\s*(?:de\\s+|:\\s*)?(\\d{1,2}:\\d{2})\\s*(?:[-–—]|a|hasta)\\s*(\\d{1,2}:\\d{2})(?![\\d:])`, 'g');
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function academicIntent(question: string) {
  const text = normalize(question);
  const requested = /\b(?:crea|prepara|arma|elabora|disena|genera|organiza|planifica|quiero|necesito)\w*\b/;
  const schedule = /\b(?:plan(?: de)?|horario(?: de)?|agenda(?: de)?)\s+(?:mi\s+)?(?:estudio|estudiar)\b/;
  const personal = /\b(?:mis?|para mi|rendimiento|disponibilidad|horario|calificaciones|cursos?|tareas?|examenes?)\b/;
  if ((requested.test(text) && schedule.test(text) && (personal.test(text) || text.trim().replace(/[.!?]+$/, '') === 'crea un plan de estudio'))
      || /\b(?:mi )?disponibilidad para (?:el )?plan\b/.test(text)) return 'plan';
  if (/\b(?:analiza|identifica|detecta|revisa)\w*\b/.test(text)
      && /\b(?:mis notas|mis calificaciones|mis cursos|mi rendimiento|riesgo|dificultades)\b/.test(text)) return 'diagnosis';
  return null;
}

export function availabilityRanges(question: string) {
  return normalize(question).matchAll(range);
}
