import { validId } from '../_shared/http.ts';
import type { TeacherScope } from '../../../src/teacher/insights.ts';

export class TeacherInputError extends Error {}
export async function teacherRequest(request: Request) {
  if (!request.body) throw new TeacherInputError('Escribe una consulta.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 16000) { await reader.cancel(); throw new TeacherInputError('La consulta supera el límite permitido.'); }
    chunks.push(value);
  }
  try {
    const all = new Uint8Array(bytes); let offset = 0;
    for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.byteLength; }
    const payload = JSON.parse(new TextDecoder().decode(all));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error();
    const { question, scope = {}, history = [], shareData } = payload;
    if (typeof question !== 'string' || !question.trim() || question.length > 2000) throw new Error();
    if (!scope || typeof scope !== 'object' || Array.isArray(scope)) throw new Error();
    if (scope.course !== undefined && (typeof scope.course !== 'string' || !scope.course.trim() || scope.course.length > 120)) throw new Error();
    if (scope.recordId !== undefined && !validId(scope.recordId)) throw new Error();
    if (!Array.isArray(history) || history.length > 6 || history.some(turn => !turn || !['user', 'assistant'].includes(turn.role) || typeof turn.content !== 'string' || turn.content.length > 1200)) throw new Error();
    if (shareData !== true) throw new TeacherInputError('Autoriza el uso del contexto docente para esta consulta de IA.');
    return { question: question.trim(), scope: { course: scope.course, recordId: scope.recordId } as TeacherScope,
      history: history.map(turn => ({ role: turn.role as 'user' | 'assistant', content: turn.content as string })) };
  } catch (error) {
    if (error instanceof TeacherInputError) throw error;
    throw new TeacherInputError('La consulta o el contexto no tienen un formato válido.');
  }
}
