// Basics exam builder math (SPEC §6.1, design Admin-Builder). Same rules as the server's
// services/exam_builder.largest_remainder, which decides the real counts on save.

/** Splits `total` by `weights`; leftovers go to the largest fractions (ties: earlier first). */
export function largestRemainder(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const counts = raw.map(Math.floor);
  const left = total - counts.reduce((a, b) => a + b, 0);
  raw
    .map((r, i) => [r - Math.floor(r), i] as const)
    .sort((a, b) => b[0] - a[0])
    .slice(0, left)
    .forEach(([, i]) => {
      counts[i]! += 1;
    });
  return counts;
}

/** Even percentages in steps of 5 that add up to 100 (the first rows get the extra fives). */
export function evenSplit(n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(100 / n / 5) * 5;
  let extra = (100 - base * n) / 5;
  return Array.from({ length: n }, () => {
    const add = extra > 0 ? 5 : 0;
    extra -= add ? 1 : 0;
    return base + add;
  });
}

export const LESSON_COLORS = ["#E0577A", "#F3B6C6", "#C77DDB", "#7EE0B0", "#F2C46B", "#8FB8F0"];

export const lessonColor = (i: number) => LESSON_COLORS[i % LESSON_COLORS.length]!;

export function availText(inBank: number, needed: number): { text: string; short: boolean } {
  return needed > inBank ? { text: `البنك فيه ${inBank} بس — زوّد أسئلة`, short: true } : { text: `${inBank} سؤال في البنك`, short: false };
}

export function sumText(sum: number): { text: string; ok: boolean } {
  return sum === 100 ? { text: "مجموع النسب 100% — جاهز", ok: true } : { text: `مجموع النسب ${sum}% — لازم يبقى 100%`, ok: false };
}

/** Same total, lessons (in order) and difficulty split. Key order is ignored (JSONB reorders keys). */
export function sameBlueprint(
  a: { total: number; lessons: { lesson_id: number; percent: number }[]; difficulty: Record<string, number> | null },
  b: { total: number; lessons: { lesson_id: number; percent: number }[]; difficulty: Record<string, number> | null },
): boolean {
  if (a.total !== b.total || a.lessons.length !== b.lessons.length) return false;
  if (a.lessons.some((l, i) => l.lesson_id !== b.lessons[i]!.lesson_id || l.percent !== b.lessons[i]!.percent)) return false;
  if (!a.difficulty || !b.difficulty) return !a.difficulty && !b.difficulty;
  return (["easy", "medium", "hard"] as const).every((k) => a.difficulty![k] === b.difficulty![k]);
}
