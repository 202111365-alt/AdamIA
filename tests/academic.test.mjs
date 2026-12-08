import assert from 'node:assert/strict';
import test from 'node:test';
import { finiteAverage, gradeChart, gradeSummary, gradeTrend, performancePercent, projectedGrade, replaceEvaluation } from '../src/academic/calculations.ts';
import { isInstitutionalEmail, isPublicSupabaseKey, safeReturnPath } from '../src/auth/domain.ts';
import { normalizeProfileName } from '../src/academic/profile-name.ts';

test('normaliza un apodo conservando todas sus palabras', () => {
  assert.equal(normalizeProfileName('  Anto   Pérez  '), 'Anto Pérez');
  assert.equal(normalizeProfileName(' \n\t '), '');
  assert.equal(normalizeProfileName('Jose\u0301'), 'José');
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

test('el gráfico conserva notas del mismo día y acumula pesos por curso de forma independiente', () => {
  const grades = [
    { courseId: 'proyectos', assessedOn: '2026-11-23', score: 20, weight: 30 },
    { courseId: 'proyectos', assessedOn: '2026-11-13', score: 10, weight: 10 },
    { courseId: 'matematica', assessedOn: '2026-11-13', score: 18, weight: 0 },
    { courseId: 'matematica', assessedOn: '2026-11-23', score: 0, weight: 20 },
    { courseId: 'proyectos', assessedOn: '2026-11-23', score: 15, weight: 10 },
  ];
  const scores = gradeChart(grades, 'scores');
  assert.deepEqual(scores.map(point => point.key), ['2026-11-13', '2026-11-23', '2026-11-23:1']);
  assert.equal(scores[0].gradesByCourse.get('matematica'), 18);
  assert.equal(scores[2].gradesByCourse.get('proyectos'), 15);
  const average = gradeChart(grades, 'average');
  assert.equal(average[0].gradesByCourse.has('matematica'), false);
  assert.equal(average[1].gradesByCourse.get('matematica'), 0);
  const projects = gradeSummary(grades.filter(grade => grade.courseId === 'proyectos'), 11);
  assert.equal(average[1].gradesByCourse.get('proyectos'), projects.average);
  assert.equal(performancePercent(projects.average), 85);
  assert.equal(performancePercent(17.5), 87.5);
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

test('compara el promedio anterior con las notas ponderadas de la última fecha', () => {
  const previous = { score: 8, weight: 40, assessedOn: '2026-10-10' };
  const latest = [
    { score: 0, weight: 20, assessedOn: '2026-10-25' },
    { score: 16, weight: 40, assessedOn: '2026-10-25' },
  ];
  assert.deepEqual(gradeTrend([...latest, previous]), { before: 8, latest: 10.67, change: 2.67 });
  assert.equal(gradeTrend(latest), null);
});

test('sustituye una sola evaluación en la proyección y conserva los pesos y las notas originales', () => {
  const grades = [{ id: 'parcial', score: 8, weight: 30.5 }, { id: 'práctica', score: 16, weight: 19.5 }];
  const simulated = replaceEvaluation(grades, 'parcial', 18);
  assert.equal(gradeSummary(simulated, 14).weight, 50);
  assert.equal(projectedGrade(simulated, 12), 14.61);
  assert.equal(gradeSummary(replaceEvaluation([{ id: 'final', score: 14, weight: 100 }], 'final', 0), 11).final, 0);
  assert.equal(grades[0].score, 8);
});
