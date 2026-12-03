import { officeTypes } from '../../../src/academic/attachments.ts';
import { InvalidInput, type validateAttachments } from './input.ts';
import { localPdf } from './pdf.ts';
import { officeText } from './office.ts';
import type { Attachment, Provider } from './provider.ts';

export async function analyzeAttachments(provider: Provider, files: ReturnType<typeof validateAttachments>) {
  const extracted = [];
  const media: Attachment[] = [];
  const limit = Math.floor(12_000 / Math.max(1, files.length));
  for (const file of files) {
    if (file.mimeType.startsWith('image/') || (file.mimeType === 'application/pdf' && provider.kind === 'gemini')) {
      media.push({ mimeType: file.mimeType, data: file.data });
      extracted.push({ nombre: file.name, formato: file.format, archivoVisual: media.length });
      continue;
    }
    if (file.mimeType === 'application/pdf') {
      const pdf = await localPdf(provider, file);
      if (pdf) extracted.push({ nombre: file.name, formato: file.format, ...pdf, texto: pdf.texto.slice(0, limit), parcial: pdf.parcial || pdf.texto.length > limit });
      continue;
    }
    const bytes = Uint8Array.from(atob(file.data), char => char.charCodeAt(0));
    let result: { text: string; partial: boolean };
    if (officeTypes.includes(file.format)) {
      result = officeText(bytes, file.format, limit);
    } else {
      try {
        const utf16 = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : null;
        const text = new TextDecoder(utf16 || 'utf-8', { fatal: true }).decode(bytes);
        if (/[\u0000-\u0008\u000e-\u001f]/.test(text)) throw new Error();
        result = { text, partial: false };
      } catch {
        throw new InvalidInput(`«${file.name}» no es un archivo de texto UTF-8 o UTF-16 legible.`);
      }
    }
    if (!result.text.trim()) throw new InvalidInput(`No se encontró contenido legible en «${file.name}».`);
    extracted.push({ nombre: file.name, formato: file.format, texto: result.text.slice(0, limit), parcial: result.partial || result.text.length > limit });
  }
  return { extracted, media };
}
