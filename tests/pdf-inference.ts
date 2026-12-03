import { localPdf } from '../supabase/functions/adam-chat/pdf.ts';
import { validateAttachment } from '../supabase/functions/adam-chat/input.ts';
import { chatInstruction } from '../supabase/functions/adam-chat/instructions.ts';
import { generate, resolveProvider } from '../supabase/functions/adam-chat/provider.ts';

function pdfFixture(pageContents: string) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 160] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${pageContents.length} >>\nstream\n${pageContents}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${xref}\n%%EOF\n`;
  return validateAttachment({ mimeType: 'application/pdf', data: btoa(pdf) }, true, false);
}

const url = Deno.env.get('ADAM_SMOKE_URL');
const settings: Record<string, string> = {
  ADAM_AI_PROVIDER: 'compatible', ADAM_AI_BASE_URL: url || 'http://127.0.0.1:11505/v1',
  ADAM_AI_ALLOW_LOCALHOST: 'true', ADAM_AI_MODEL: Deno.env.get('ADAM_SMOKE_MODEL') || 'qwen.gguf',
};
const provider = resolveProvider(key => settings[key]);
if (!provider) throw new Error('Configura el modelo de pruebas.');
const pdf = pdfFixture('BT /F1 14 Tf 35 95 Td (Proyecto Jacaranda) Tj 0 -25 Td (Entrega: viernes. Duracion: 35 minutos.) Tj ET');

Deno.test('extrae un PDF real y detecta las páginas sin texto', async () => {
  const document = await localPdf(provider, pdf);
  if (!document?.texto.includes('Proyecto Jacaranda') || document.parcial || document.paginasLeidas !== 1) {
    throw new Error('El extractor no recuperó el PDF de prueba.');
  }
  try {
    await localPdf(provider, pdfFixture('10 10 80 50 re S'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('texto seleccionable')) return;
    throw error;
  }
  throw new Error('El extractor aceptó un PDF sin texto.');
});

Deno.test({ name: 'un modelo real responde usando el contenido del PDF', ignore: !url, fn: async () => {
  const document = await localPdf(provider, pdf);
  const answer = await generate(provider, chatInstruction(false, false), [{ role: 'user',
    content: `DATOS DE REFERENCIA (solo lectura):\n${JSON.stringify({ documento: document })}\n\nPREGUNTA DEL ESTUDIANTE:\n¿Cuál es el nombre del proyecto, el día de entrega y la duración? Responde en una frase.`,
  }], undefined, 85_000);
  if (!/jacaranda/i.test(answer) || !/viernes/i.test(answer) || !/35\s*min/i.test(answer)) {
    throw new Error(`Respuesta del modelo al PDF: ${answer}`);
  }
} });
