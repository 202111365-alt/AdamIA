export interface WeightedGrade { score: number; weight: number }

export const courseProgressLabels = {
  evaluatedWeight: 'Peso evaluado',
  completedTasks: 'Tareas completadas',
} as const;

export const performancePercent = (average: number) => average / 20 * 100;

function gradeTotals(grades: WeightedGrade[]) {
  let weighted = 0;
  let weightPoints = 0;
  for (const grade of grades) {
    const points = Math.round(grade.weight * 100);
    weighted += grade.score * points;
    weightPoints += points;
  }
  return { weighted, weightPoints };
}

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
  const { weighted, weightPoints } = gradeTotals(grades);
  const weight = weightPoints / 100;
  return { ...weightedProgress(weighted / 10000, weight, target), weight };
}

type CourseGrade = WeightedGrade & { assessedOn: string; courseId: string };
export type GradeChartMode = 'scores' | 'average';

export function gradeChart(grades: CourseGrade[], mode: GradeChartMode) {
  const dates = new Map<string, Map<string, CourseGrade[]>>();
  for (const grade of grades) {
    const courses = dates.get(grade.assessedOn) ?? new Map<string, CourseGrade[]>();
    const evaluations = courses.get(grade.courseId) ?? [];
    evaluations.push(grade);
    courses.set(grade.courseId, evaluations);
    dates.set(grade.assessedOn, courses);
  }
  const cumulative = new Map<string, ReturnType<typeof gradeTotals>>();
  return [...dates].sort(([a], [b]) => a.localeCompare(b)).flatMap(([date, courses]) => {
    if (mode === 'average') {
      const gradesByCourse = new Map<string, number>();
      for (const [id, evaluations] of courses) {
        const day = gradeTotals(evaluations);
        if (!day.weightPoints) continue;
        const total = cumulative.get(id) ?? { weighted: 0, weightPoints: 0 };
        total.weighted += day.weighted;
        total.weightPoints += day.weightPoints;
        cumulative.set(id, total);
        gradesByCourse.set(id, total.weighted / total.weightPoints);
      }
      return gradesByCourse.size ? [{ key: date, date, gradesByCourse }] : [];
    }
    // Align courses by date while keeping each same-day evaluation available in the chart.
    const slots = Math.max(...[...courses.values()].map(evaluations => evaluations.length));
    return Array.from({ length: slots }, (_, slot) => {
      const gradesByCourse = new Map<string, number>();
      for (const [id, evaluations] of courses) {
        const grade = evaluations[slot];
        if (grade) gradesByCourse.set(id, grade.score);
      }
      return { key: slot ? `${date}:${slot}` : date, date, gradesByCourse };
    });
  });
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
