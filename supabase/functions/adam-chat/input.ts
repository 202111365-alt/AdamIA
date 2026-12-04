import type { Attachment } from './provider.ts';
import { acceptedExtensions, fileExtension, imageTypes, maxChatBytes, maxChatFiles, maxFileBytes, validAttachmentName, type FileCapabilities } from '../../../src/academic/attachments.ts';

const signatures: Record<string, number[]> = {
  'application/pdf': [37, 80, 68, 70, 45],
  'image/jpeg': [255, 216, 255],
  'image/png': [137, 80, 78, 71, 13, 10, 26, 10],
  'image/webp': [82, 73, 70, 70],
};

export class InvalidInput extends Error {}

export async function boundedJson(request: Request) {
  const limit = Math.ceil(maxChatBytes * 4 / 3) + 8192;
  if (!request.body || Number(request.headers.get('content-length') || 0) > limit) throw new InvalidInput('Los adjuntos superan el límite de 6 MB.');
  const stream = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  for (;;) {
    const { value, done } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await stream.cancel(); throw new InvalidInput('Los adjuntos superan el límite de 6 MB.'); }
    body += decoder.decode(value, { stream: true });
  }
  try {
    const parsed: unknown = JSON.parse(body + decoder.decode());
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch { throw new InvalidInput('La solicitud no tiene un formato válido.'); }
}

export function validateAttachment(input: unknown, allowPdf: boolean, allowImages: boolean): Attachment | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== 'object') throw new InvalidInput('El adjunto no tiene un formato válido.');
  const { mimeType, data } = input as Partial<Attachment>;
  const signature = typeof mimeType === 'string' && Object.hasOwn(signatures, mimeType) ? signatures[mimeType] : undefined;
  if (!signature || !mimeType || (mimeType === 'application/pdf' ? !allowPdf : !allowImages)) throw new InvalidInput('Ese tipo de archivo no está habilitado.');
  fileSize(data);
  const prefix = atob(data.slice(0, 16));
  if (!signature.every((byte, index) => prefix.charCodeAt(index) === byte)
    || (mimeType === 'image/webp' && prefix.slice(8, 12) !== 'WEBP')) throw new InvalidInput('El archivo no coincide con el formato indicado.');
  return { mimeType, data };
}

function fileSize(data: unknown): asserts data is string {
  if (typeof data !== 'string' || data.length > maxFileBytes * 4 / 3 || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new InvalidInput('El archivo supera 3 MB o no tiene un formato válido.');
  }
}

export function validateAttachments(input: unknown, legacy: unknown, capabilities: FileCapabilities) {
  if (input === undefined) {
    const item = validateAttachment(legacy, capabilities.pdf, capabilities.images);
    return item ? [{ ...item, name: item.mimeType === 'application/pdf' ? 'Adjunto PDF' : 'Imagen adjunta', format: item.mimeType === 'application/pdf' ? 'pdf' : 'image' }] : [];
  }
  if (!Array.isArray(input) || input.length > maxChatFiles || legacy != null) throw new InvalidInput(`Puedes adjuntar hasta ${maxChatFiles} archivos por mensaje.`);
  const allowed = acceptedExtensions(capabilities);
  let total = 0;
  return input.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new InvalidInput('El adjunto no tiene un formato válido.');
    const { name, data } = item as { name?: unknown; data?: unknown };
    if (typeof name !== 'string' || !validAttachmentName(name)) throw new InvalidInput('El nombre del adjunto no es válido.');
    const format = fileExtension(name);
    if (!allowed.includes(format)) throw new InvalidInput('Ese tipo de archivo no está habilitado.');
    fileSize(data);
    total += data.length * 3 / 4 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
    if (total > maxChatBytes) throw new InvalidInput('Los archivos pueden sumar hasta 6 MB.');
    const mimeType = format === 'pdf' ? 'application/pdf' : Object.hasOwn(imageTypes, format) ? imageTypes[format as keyof typeof imageTypes] : '';
    if (mimeType) validateAttachment({ mimeType, data }, capabilities.pdf, capabilities.images);
    return { name, format, mimeType, data };
  });
}

export type Proposal =
  | { kind: 'task.create'; courseId: string | null; courseName?: string; title: string; due: string; priority: string }
  | { kind: 'grade.update'; gradeId: string; courseName?: string; title: string; expectedScore: number; score: number };

export function modelResult(output: string, courses: { id: string; name?: string }[], grades: { id: string; course_id?: string; title: string; score: number }[], proposalsAllowed: boolean) {
  const clean = output.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
  try {
    const decoded = JSON.parse(clean);
    if (typeof decoded?.answer !== 'string' || !decoded.answer.trim()) return { answer: '', proposal: null };
    const draft = decoded.proposal;
    let proposal: Proposal | null = null;
    if (proposalsAllowed && draft?.kind === 'task.create') {
      const title = typeof draft.title === 'string' ? draft.title.trim() : '';
      const course = courses.find(item => item.id === draft.courseId);
      const courseId = draft.courseId === null ? null : course?.id;
      const date = typeof draft.due === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(draft.due) ? new Date(`${draft.due}T00:00:00Z`) : null;
      if (title && title.length <= 200 && courseId !== undefined && date && Number.isFinite(date.getTime())
        && date.toISOString().slice(0, 10) === draft.due && ['Alta', 'Media', 'Baja'].includes(draft.priority)) {
        proposal = { kind: draft.kind, courseId, courseName: course?.name, title, due: draft.due, priority: draft.priority };
      }
    }
    if (proposalsAllowed && draft?.kind === 'grade.update') {
      const grade = grades.find(item => item.id === draft.gradeId);
      if (grade && typeof draft.score === 'number' && Number.isFinite(draft.score) && draft.score >= 0 && draft.score <= 20
        && Math.abs(draft.score * 100 - Math.round(draft.score * 100)) < 1e-8 && draft.score !== grade.score) {
        proposal = { kind: draft.kind, gradeId: grade.id, courseName: courses.find(item => item.id === grade.course_id)?.name,
          title: grade.title, expectedScore: grade.score, score: draft.score };
      }
    }
    const answer = decoded.answer.trim().slice(0, 12000);
    return { answer: draft && !proposal ? `${answer.slice(0, 11800)}\n\nNo se generó una propuesta válida. Puedes realizar el cambio desde su módulo.` : answer, proposal };
  } catch {
    const plain = clean.replace(/(?:^|\n)\s*["']?proposal["']?\s*:\s*[\s\S]*$/i, '').replace(/^answer\s*:\s*/i, '').trim();
    return { answer: clean.startsWith('{') ? '' : plain.slice(0, 12000), proposal: null };
  }
}
