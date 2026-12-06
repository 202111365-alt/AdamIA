export interface WeightedGrade { score: number; weight: number }

export function gradeSummary(grades: WeightedGrade[], target: number) {
  // Weight is stored to two decimal places. Convert to basis points to avoid rounding debt.
  const weighted = grades.reduce((sum, grade) => sum + grade.score * Math.round(grade.weight * 100), 0);
  const weightPoints = grades.reduce((sum, grade) => sum + Math.round(grade.weight * 100), 0);
  const remainingPoints = Math.max(0, 10000 - weightPoints);
  const needed = remainingPoints ? (target * 10000 - weighted) / remainingPoints : null;
  return {
    average: weightPoints ? weighted / weightPoints : null,
    weight: weightPoints / 100,
    remaining: remainingPoints / 100,
    needed,
    final: remainingPoints ? null : weighted / weightPoints,
  };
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
