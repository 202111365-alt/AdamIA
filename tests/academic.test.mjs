import assert from 'node:assert/strict';
import test from 'node:test';
import { finiteAverage, gradeSummary, projectedGrade } from '../src/academic/calculations.ts';
import { isInstitutionalEmail, isPublicSupabaseKey, safeReturnPath } from '../src/auth/domain.ts';
import { normalizeProfileName } from '../src/academic/profile-name.ts';
import { qrApprovalOrigin } from '../src/auth/qr-origin.ts';

test('normaliza un apodo conservando todas sus palabras', () => {
  assert.equal(normalizeProfileName('  Anto   Pérez  '), 'Anto Pérez');
  assert.equal(normalizeProfileName(' \n\t '), '');
  assert.equal(normalizeProfileName('Jose\u0301'), 'José');
});

test('el QR utiliza un origen HTTPS y rechaza localizadores de bucle local', () => {
  const local = 'http://localhost:5173';
  assert.equal(qrApprovalOrigin(local), null);
  assert.equal(qrApprovalOrigin('https://[::1]:5173'), null);
  assert.equal(qrApprovalOrigin(local, 'http://192.168.1.5'), null);
  assert.equal(qrApprovalOrigin(local, 'https://admin:clave@adamia.example'), null);
  assert.equal(qrApprovalOrigin(local, 'https://adamia.example/configuracion'), null);
  assert.equal(qrApprovalOrigin(local, 'https://adamia.example'), 'https://adamia.example');
  assert.equal(qrApprovalOrigin('https://adamia.example'), 'https://adamia.example');
});

test('acepta solo el dominio institucional exacto', () => {
  assert.equal(isInstitutionalEmail(' Alumna@URP.EDU.PE '), true);
  for (const email of ['a@urp.edu.pe.ejemplo.org', 'a@facultad.urp.edu.pe', 'a@@urp.edu.pe', '@urp.edu.pe', 'a @urp.edu.pe']) {
    assert.equal(isInstitutionalEmail(email), false);
  }
});

test('preserva rutas internas y rechaza destinos externos o circulares', () => {
  const origin = 'https://adam.example';
  assert.equal(safeReturnPath('/tareas?q=examen', origin), '/tareas?q=examen');
  for (const input of ['//otro.example', '/\\otro.example', 'https://otro.example', '/auth/callback', '/acceso']) {
    assert.equal(safeReturnPath(input, origin), '/dashboard');
  }
});

test('acepta claves publicables o anon y rechaza claves de servicio', () => {
  const token = role => 'header.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.signature';
  assert.equal(isPublicSupabaseKey('sb_publishable_test'), true);
  assert.equal(isPublicSupabaseKey(token('anon')), true);
  assert.equal(isPublicSupabaseKey(token('service_role')), false);
  assert.equal(isPublicSupabaseKey('sb_secret_test'), false);
});

test('distingue una calificación de cero de la ausencia de evaluaciones', () => {
  assert.equal(gradeSummary([], 11).average, null);
  assert.equal(finiteAverage([null, 0, 16]), 8);
  assert.equal(gradeSummary([{ score: 0, weight: 100 }], 11).final, 0);
});

test('calcula una meta con pesos parciales y fraccionarios', () => {
  const grades = [{ score: 12, weight: 20.25 }, { score: 16, weight: 29.75 }];
  const summary = gradeSummary(grades, 13);
  assert.equal(summary.weight, 50);
  assert.equal(summary.remaining, 50);
  assert.equal(summary.average, 14.38);
  assert.equal(summary.needed, 11.62);
  assert.equal(projectedGrade(grades, 11.62), 13);
  assert.equal(gradeSummary([{ score: 4, weight: 80 }], 11).needed > 20, true);
});
