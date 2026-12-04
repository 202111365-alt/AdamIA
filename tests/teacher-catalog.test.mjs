import assert from 'node:assert/strict';
import test from 'node:test';
import { upgradeDemoCatalog } from '../src/teacher/demo.ts';
import { defaultRules, reconcileAlerts, summarizeCourses } from '../src/teacher/domain.ts';

test('actualiza el catálogo anterior sin borrar notas ni seguimientos y no duplica el nuevo curso', () => {
  const previous = reconcileAlerts({ rules: defaultRules, records: [{ id: 'demo-student-3', teacher_id: 'demo-teacher', name: 'Diego',
    course: 'Cálculo II', email: 'diego@urp.edu.pe', grade: 8, sessions: 12, absences: 0, late: 0, updated_at: '2026-12-03' }], alerts: [], followups: [] });
  previous.alerts[0].status = 'en_seguimiento';
  previous.followups.push({ id: 'saved', alert_id: previous.alerts[0].id, comment: 'Comentario guardado', action: 'Tutoría', status: 'en_seguimiento' });
  const updated = upgradeDemoCatalog(previous);
  assert.equal(updated.records[0].course, 'Matemática 1');
  assert.equal(updated.records[0].grade, 8);
  assert.equal(updated.alerts[0].id, previous.alerts[0].id);
  assert.equal(updated.alerts[0].status, 'en_seguimiento');
  assert.deepEqual(updated.followups, previous.followups);
  assert.equal(updated.records.filter(record => record.course === 'Arquitectura y Evolución de Software').length, 3);
  assert.deepEqual(upgradeDemoCatalog(updated), updated);
  assert.equal(summarizeCourses(updated).length, 2);
  assert.equal(previous.records[0].course, 'Cálculo II');
});
