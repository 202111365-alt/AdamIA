import assert from 'node:assert/strict';
import test from 'node:test';
import { boundedJson, modelResult, validateAttachment } from '../supabase/functions/adam-chat/input.ts';
import { resolveProvider } from '../supabase/functions/adam-chat/provider.ts';
import { summarizeOutcome } from '../supabase/functions/adam-chat/context.ts';

test('consentimiento y validación de adjuntos PDF e imágenes en el servidor', async () => {
  const pdf = { mimeType: 'application/pdf', data: Buffer.from('%PDF-1.4\n').toString('base64') };
  assert.deepEqual(validateAttachment(pdf, true, false), pdf);
  assert.throws(() => validateAttachment(pdf, false, true), /habilitado/);
  assert.throws(() => validateAttachment({ ...pdf, mimeType: 'image/png' }, true, true), /formato indicado/);
  assert.throws(() => validateAttachment({ ...pdf, mimeType: 'constructor' }, true, true), /habilitado/);
  assert.throws(() => validateAttachment({ ...pdf, data: 'A'.repeat(4194308) }, true, true), /3 MB/);
  assert.deepEqual(await boundedJson(new Request('http://localhost', { method: 'POST', body: '{"shareAcademic":true}' })), { shareAcademic: true });
  await assert.rejects(boundedJson(new Request('http://localhost', { method: 'POST', body: '[]' })), /formato válido/);
});

test('el modelo solo prepara propuestas válidas sobre registros autorizados', () => {
  const grade = { id: 'mine', title: 'Parcial', score: 15 };
  const response = (proposal) => JSON.stringify({ answer: 'Revisa la propuesta.', proposal });
  const draft = { kind: 'grade.update', gradeId: 'mine', score: 15.25 };
  assert.equal(modelResult(response(draft), [], [grade], true).proposal.expectedScore, 15);
  assert.equal(modelResult(response(draft), [], [grade], false).proposal, null);
  assert.equal(modelResult(response({ ...draft, gradeId: 'foreign' }), [], [grade], true).proposal, null);
  assert.equal(modelResult(response({ ...draft, score: 15.255 }), [], [grade], true).proposal, null);
  assert.equal(modelResult(response({ kind: 'task.create', title: 'Entrega', due: '2026-02-30', courseId: null, priority: 'Media' }), [], [], true).proposal, null);
});

test('calcula la meta particular con todos los pesos y detecta metas inviables', () => {
  const course = { course_id: 'id', course_name: 'Cálculo', goal: 12, weight: 60, contribution: 8.6 };
  assert.equal(summarizeOutcome(course).notaMinimaEnPesoPendiente, 8.5);
  assert.equal(summarizeOutcome(course).promedioEvaluado, 14.33);
  assert.equal(summarizeOutcome({ ...course, contribution: 0 }).alcanzable, false);
  assert.equal(summarizeOutcome({ ...course, weight: 100, contribution: 0 }).notaFinal, 0);
});

test('el proveedor solo acepta HTTPS o el bucle local habilitado por el servidor', () => {
  const env = { ADAM_AI_PROVIDER: 'compatible', ADAM_AI_MODEL: 'qwen', ADAM_AI_BASE_URL: 'http://127.0.0.1:11505/v1' };
  assert.equal(resolveProvider(key => env[key]), null);
  env.ADAM_AI_ALLOW_LOCALHOST = 'true';
  assert.equal(resolveProvider(key => env[key]).url, 'http://127.0.0.1:11505/v1/chat/completions');
  env.ADAM_AI_BASE_URL = 'https://admin:password@model.example/v1';
  assert.equal(resolveProvider(key => env[key]), null);
});
