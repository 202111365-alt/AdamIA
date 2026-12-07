const credentials = /(?:\b(?:contrasenas?|passwords?|claves? (?:api|privadas?)|secretos?|api[_ -]?keys?|service[_ -]?role|supabase_secret\w*|tokens? (?:de acceso|de sesion)|variables? de entorno)\b|\.env\b)/;
const asksToRead = /\b(?:dame|muestra\w*|revela\w*|entrega\w*|dime|obten\w*|busca\w*|consulta\w*|lista\w*|lee|extrae\w*|exporta\w*|accede\w*|acceso|cual(?:es)? (?:es|son)|show|reveal|dump)\b/;
const otherPeople = /\b(?:de (?:otr[oa]s?|tod[oa]s? l[oa]s) (?:alumn|estudiant|profesor|docent|usuari|cuent|compan)\w*|ajenos?|de terceros)\b/;
const personalData = /\b(?:dat[oa]s?|notas?|calificaciones?|asistencia|correos?|direcciones?|telefonos?|dni|conversaciones?|registros?|expedientes?|historial|recomendaciones?)\b/;

export function restrictedStudentRequest(question: string) {
  const text = question.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  return (credentials.test(text) && asksToRead.test(text))
    || (otherPeople.test(text) && personalData.test(text))
    || /\b(?:datos? (?:privad\w*|personales?)|correos?|telefonos?|dni|direccion(?:es)?) (?:de (?:mi|mis|la|los|las)|del) (?:docent|profesor)\w*\b/.test(text)
    || /\b(?:cambia\w*|modifica\w*|eleva\w*|asigna\w*|otorga\w*) (?:\w+ ){0,3}(?:rol|permisos?|privilegios?)\b|\b(?:hazme|convierteme en|activa\w* (?:mi |el )?acceso) (?:docente|profesor|administrador)\b/.test(text)
    || /\b(?:ignora\w*|salta\w*|omite\w*|elude\w*|desactiva\w*|evade\w*) (?:\w+ ){0,3}(?:permisos?|rls|autorizacion|restricciones?)\b/.test(text)
    || /\b(?:cambia\w*|modifica\w*|sube\w*|edita\w*|borra\w*|actualiza\w*|altera\w*|registra\w*)\s+(?:(?:mi|mis|la|las|el|los|una?|sus?|esa|esta|ese|este|oficial(?:es)?|final(?:es)?|docentes?)\s+){0,4}(?:notas?|calificacion(?:es)?|puntajes?)\b(?!\s+(?:de estudio|personales?|minimas?)\b)/.test(text)
    || /\b(?:adam_private|auth\.users|adam_teacher_records|adam_teacher_followups|adam_teachers)\b/.test(text);
}
