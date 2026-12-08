export interface WeightedGrade { score: number; weight: number }

export const courseProgressLabels = {
  evaluatedWeight: 'Peso evaluado',
  completedTasks: 'Tareas completadas',
} as const;

export function weightedProgress(contribution: number, weight: number, target: number) {
  const remaining = Math.max(0, 10000 - Math.round(weight * 100)) / 100;
  return {
    average: weight ? contribution * 100 / weight : null,
    remaining,
    needed: remaining ? (target - contribution) * 100 / remaining : null,
    final: remaining ? null : contribution,
  };
}

export function minimumGrade(needed: number | null) {
  return needed === null ? null : Math.ceil(Math.max(0, needed - 1e-9) * 100) / 100;
}

export function gradeSummary(grades: WeightedGrade[], target: number) {
  // Weight is stored to two decimal places. Convert to basis points to avoid rounding debt.
  const weighted = grades.reduce((sum, grade) => sum + grade.score * Math.round(grade.weight * 100), 0);
  const weightPoints = grades.reduce((sum, grade) => sum + Math.round(grade.weight * 100), 0);
  const weight = weightPoints / 100;
  return { ...weightedProgress(weighted / 10000, weight, target), weight };
}

export function projectedGrade(grades: WeightedGrade[], estimate: number) {
  const summary = gradeSummary(grades, 0);
  return ((summary.average ?? 0) * summary.weight + estimate * summary.remaining) / 100;
}

export function gradeTrend(grades: (WeightedGrade & { assessedOn?: string })[]) {
  const dated = grades.filter((grade): grade is WeightedGrade & { assessedOn: string } => Boolean(grade.assessedOn));
  const latestDate = dated.reduce((latest, grade) => grade.assessedOn > latest ? grade.assessedOn : latest, '');
  const before = gradeSummary(dated.filter(grade => grade.assessedOn !== latestDate), 0).average;
  const latest = gradeSummary(dated.filter(grade => grade.assessedOn === latestDate), 0).average;
  if (before === null || latest === null) return null;
  const round = (value: number) => Math.round(value * 100) / 100;
  return { before: round(before), latest: round(latest), change: round(latest - before) };
}

export function replaceEvaluation<T extends WeightedGrade & { id: string }>(grades: T[], id: string, score: number): T[] {
  return grades.map(grade => grade.id === id ? { ...grade, score } : grade);
}

export function finiteAverage(values: (number | null)[]) {
  const known = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
}
