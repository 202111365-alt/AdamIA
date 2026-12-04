import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { generate, resolveProvider } from '../supabase/functions/adam-chat/provider.ts';
import { modelResult, validateAttachment } from '../supabase/functions/adam-chat/input.ts';
import { chatInstruction, studentTurn } from '../supabase/functions/adam-chat/instructions.ts';
import { summarizeOutcome } from '../supabase/functions/adam-chat/context.ts';

const configuration = {
  ADAM_AI_PROVIDER: 'compatible', ADAM_AI_MODEL: process.env.ADAM_SMOKE_MODEL || 'qwen.gguf',
  ADAM_AI_BASE_URL: process.env.ADAM_SMOKE_URL || 'http://127.0.0.1:11505/v1', ADAM_AI_ALLOW_LOCALHOST: 'true',
  ADAM_AI_API_KEY: process.env.ADAM_SMOKE_API_KEY,
};
const provider = resolveProvider(name => configuration[name]);
assert.ok(provider);

const cases = [
  {
    label: 'contexto conversacional en español',
    messages: [{ role: 'user', content: 'En los ejemplos de esta conversación, mi tema de estudio se llama Proyecto Lucero.' },
      { role: 'user', content: '¿Cuál es el nombre de mi tema de estudio? Responde en español en una frase breve.' }],
    matches: /lucero/i,
  },
  {
    label: 'ejercicio y explicación en español',
    messages: [{ role: 'user', content: 'En dos pasos y en español, explica cómo despejar x en 2x + 4 = 10.' }],
    matches: /(?:x\s*=\s*3|x\s*es\s*3|valor[\s\S]{0,40}\b3\b)/i,
  },
  {
    label: 'meta ponderada con una fórmula real calculada antes de invocar el modelo',
    messages: [{ role: 'user', content: `DATOS DE REFERENCIA (solo lectura):\n${JSON.stringify({ academico: { calculosVerificados: [summarizeOutcome({
      course_name: 'Cálculo', course_id: 'fixture', goal: 12, weight: 60, contribution: 8.6,
    })] } })}\n\nPREGUNTA DEL ESTUDIANTE:\n¿Qué nota mínima necesito para Cálculo? Responde en una frase.` }],
    matches: /8[.,]5/,
    structured: true,
  },
  {
    label: 'plan de estudio con fechas y datos autorizados de prueba',
    messages: [{ role: 'user', content: 'DATOS DE REFERENCIA: fecha actual 2026-12-03. Examen de Álgebra el 2026-12-04. Entrega de Física el 2026-12-06. PREGUNTA: ¿Qué estudio primero? Prepara un plan de dos sesiones y menciona Álgebra y Física.' }],
    matches: /(?=[\s\S]*[áa]lgebra)(?=[\s\S]*f[íi]sica)/i,
  },
  {
    label: 'preferencias de estudio guardadas con permiso',
    messages: [{ role: 'user', content: studentTurn({
      fechaLocal: '2026-12-03', academico: null, memoriaAutorizada: [],
      preferenciasDeEstudio: 'Solo puedo estudiar el martes y dispongo de 25 minutos.', cambiosAutorizados: false,
    }, 'Organiza una sesión de repaso para mí con el día y la duración.', true) }],
    focusedMemory: true,
    matches: /(?=[\s\S]*martes)(?=[\s\S]*25\s*(?:min|m\b))/i,
    excludes: /task\.create|grade\.update|\b20(?:0\d|1\d|2[0-5])\b|\b\d{1,2}:\d{2}\b/i,
  },
];
if (process.env.ADAM_SMOKE_IMAGE) {
  const data = (await readFile(process.env.ADAM_SMOKE_IMAGE)).toString('base64');
  const image = validateAttachment({ mimeType: 'image/png', data }, false, true);
  const answer = await generate(provider, 'Identify a visible feature of the test image.', [{ role: 'user', content: 'What is the color of this image? Answer using one word.' }], image, 60_000);
  console.log(JSON.stringify({ label: 'análisis de un PNG rojo con un modelo visual real', answer }));
  assert.match(answer, /\b(red|rojo|roja)\b/i);
} else {
  for (const { label, messages, matches, excludes, structured = false, focusedMemory = false } of cases) {
    const raw = await generate(provider, chatInstruction(structured, false, focusedMemory), messages, undefined, 85_000, structured);
    const { answer } = modelResult(raw, [], [], false);
    console.log(JSON.stringify({ label, answer }));
    assert.match(answer, matches);
    if (excludes) assert.doesNotMatch(answer, excludes);
  }
}
