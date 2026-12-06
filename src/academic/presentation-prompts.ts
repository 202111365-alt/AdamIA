export const teacherPresentationCases = `Estadística: Estudiante A, 08/20, cuatro faltas en diez clases, revisión pendiente.
Arquitectura de software: Estudiante B, 12/20, una falta en diez clases, seguimiento abierto.
Arquitectura de software: Estudiante C, 17/20, asistencia completa.
Umbrales: nota inferior a 11/20, faltas desde el 30 %. Para redactar un mensaje usa Estudiante A.`;

// General prompts only. Academic records, attachments and conversation history stay in AdamIA.
export function publicStudyQuestion(value: string, ownName?: string) {
  const text = value.trim();
  const plain = text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const name = typeof ownName === 'string' ? ownName.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase() : '';
  if (!text || /[\w.+-]+@[\w.-]+|\b\d(?:[\s().+-]*\d){7,}\b/.test(text)
    || (name && name.length > 4 && plain.includes(name))
    || /\b(?:me llamo|mi (?:nombre|correo|direccion|telefono|dni|codigo de alumno|contrasena)|se llama|mis (?:notas|calificaciones|estudiantes|alumnos)|padr[oó]n real|historial privado)\b/.test(plain)) return null;
  return text;
}
