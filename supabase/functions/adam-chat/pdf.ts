import { getDocumentProxy } from 'npm:unpdf@2.2.3';
import { InvalidInput } from './input.ts';
import type { Attachment, Provider } from './provider.ts';

const pageLimit = 8;
const textLimit = 12_000;

export async function localPdf(provider: Provider, attachment: Attachment | undefined) {
  if (provider.kind === 'gemini' || attachment?.mimeType !== 'application/pdf') return null;
  try {
    const bytes = Uint8Array.from(atob(attachment.data), character => character.charCodeAt(0));
    const pdf = await getDocumentProxy(bytes, {
      stopAtErrors: true, useSystemFonts: false, useWorkerFetch: false, useWasm: false, maxImageSize: 4_194_304,
    });
    try {
      let texto = '';
      let paginasLeidas = 0;
      const lastPage = Math.min(pdf.numPages, pageLimit);
      for (let number = 1; number <= lastPage && texto.length < textLimit; number++) {
        const page = await pdf.getPage(number);
        const { items } = await page.getTextContent();
        texto += `${items.map(item => 'str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '').join('').trim()}\n`;
        paginasLeidas = number;
        page.cleanup();
      }
      if (!texto.trim()) throw new InvalidInput('El PDF no tiene texto seleccionable en las primeras páginas. Envía una imagen de la página si el modelo admite imágenes.');
      return { texto: texto.slice(0, textLimit).trim(), paginasLeidas, paginasTotales: pdf.numPages,
        parcial: paginasLeidas < pdf.numPages || texto.length > textLimit };
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch (error) {
    if (error instanceof InvalidInput) throw error;
    throw new InvalidInput('AdamIA no pudo leer el PDF. Comprueba que el archivo abre y que no esté protegido con contraseña.');
  }
}
