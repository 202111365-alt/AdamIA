import { getDocumentProxy } from 'npm:unpdf@2.2.3';
import { InvalidInput } from './input.ts';
import type { Attachment, Provider } from './provider.ts';
import { extractRelevant } from './relevance.ts';

export async function localPdf(provider: Provider, attachment: Attachment | undefined, question = '', textLimit = 12_000) {
  if (provider.kind === 'gemini' || attachment?.mimeType !== 'application/pdf') return null;
  try {
    const bytes = Uint8Array.from(atob(attachment.data), character => character.charCodeAt(0));
    const pdf = await getDocumentProxy(bytes, {
      stopAtErrors: true, useSystemFonts: false, useWorkerFetch: false, useWasm: false, maxImageSize: 4_194_304,
    });
    try {
      const pages: string[] = [];
      const lastPage = Math.min(pdf.numPages, question ? 20 : 8);
      let clipped = false;
      for (let number = 1; number <= lastPage; number++) {
        const page = await pdf.getPage(number);
        const { items } = await page.getTextContent();
        const content = items.map(item => 'str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '').join('').trim();
        if (content.length > 4500) clipped = true;
        pages.push(content ? `[Página ${number}]\n${content.slice(0, 4500)}` : '');
        page.cleanup();
      }
      if (!pages.some(Boolean)) throw new InvalidInput('El PDF no tiene texto seleccionable en las primeras páginas. Envía una imagen de la página si el modelo admite imágenes.');
      const { pieces, partial } = extractRelevant(pages, question, textLimit, value => value);
      return { texto: pieces.map(piece => piece.text).join('\n\n'), paginasLeidas: lastPage, paginasTotales: pdf.numPages,
        paginasCitadas: pieces.map(piece => piece.index + 1), parcial: lastPage < pdf.numPages || clipped || partial };
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch (error) {
    if (error instanceof InvalidInput) throw error;
    throw new InvalidInput('AdamIA no pudo leer el PDF. Comprueba que el archivo abre y que no esté protegido con contraseña.');
  }
}
