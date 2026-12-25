// Pure helpers for «تحليلاتي» (design Analytics); unit-tested in unit/analytics.test.ts.
import { lessonsLeftText } from "@/lib/student-home";
import { isStrong } from "@/lib/thresholds";
import type { AnalyticsLesson, AnalyticsOut, AnalyticsStage, AnalyticsWeek } from "@/lib/types";

export const STAGE_TAB: Record<AnalyticsStage, string> = { basics: "البيزكس", advanced: "الأدفانسد" };
export const PAGE_TITLE: Record<AnalyticsStage, string> = { basics: "مستواك في البيزكس", advanced: "مستواك في الأدفانسد" };
export const CHART_TITLE: Record<AnalyticsStage, string> = { basics: "نسبتك في الكويزات على مدار البيزكس", advanced: "سكورك في الموك من موك للتاني" };
export const MAP_TITLE: Record<AnalyticsStage, string> = { basics: "خريطة الدروس", advanced: "أداءك في الموك حسب الدرس" };

export type Kpi = { label: string; value: string; unit?: string; note: string; ltrNote?: boolean };

const NUM = new Intl.NumberFormat("en-US");

/** "غبت حصة واحدة" with Arabic number agreement. */
export function absentText(n: number): string {
  if (n <= 0) return "مغبتش ولا مرة";
  if (n === 1) return "غبت حصة واحدة";
  if (n === 2) return "غبت حصتين";
  if (n <= 10) return `غبت ${n} حصص`;
  return `غبت ${n} حصة`;
}

function attendanceKpi(a: AnalyticsOut["attendance"]): Kpi {
  return a.total
    ? { label: "الحضور", value: String(a.rate ?? 0), unit: "%", note: absentText(a.absent) }
    : { label: "الحضور", value: "—", note: "لسه مفيش حصص" };
}

function pointsKpi(p: AnalyticsOut["points"]): Kpi {
  return p
    ? { label: "نقطك", value: NUM.format(p.points), note: `الترتيب ${p.rank} في الجروب` }
    : { label: "نقطك", value: "—", note: "لسه مش في جروب" };
}

/** "الجاي السبت" when the next mock is within a week, else "الجاي 12 يناير". */
export function nextMockText(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "";
  const at = new Date(iso);
  const opts: Intl.DateTimeFormatOptions =
    at.getTime() - now.getTime() < 6.5 * 86_400_000 ? { weekday: "long" } : { day: "numeric", month: "long" };
  return `الجاي ${new Intl.DateTimeFormat("ar-EG", { timeZone: "Africa/Cairo", ...opts }).format(at)}`;
}

/** The five KPI cards of the design, in its order. */
export function kpis(data: AnalyticsOut, now: Date = new Date()): Kpi[] {
  if (data.stage === "advanced") {
    const a = data.advanced;
    const done = a?.mocks_done ?? 0;
    return [
      a?.avg_scaled != null
        ? { label: "متوسط السكور", value: String(a.avg_scaled), unit: ` / ${a.scaled_max}`, note: `من ${done} موك` }
        : { label: "متوسط السكور", value: "—", note: "لسه ما حليتش موك" },
      a?.best_scaled != null
        ? { label: "أعلى سكور", value: String(a.best_scaled), note: a.best_title ?? "", ltrNote: true }
        : { label: "أعلى سكور", value: "—", note: "هيظهر بعد أول موك" },
      { label: "موك اتحل", value: String(done), unit: ` / ${a?.mocks_total ?? 0}`, note: nextMockText(a?.next_mock_at ?? null, now) },
      attendanceKpi(data.attendance),
      pointsKpi(data.points),
    ];
  }
  const b = data.basics;
  const left = (b?.lessons_total ?? 0) - (b?.lessons_done ?? 0);
  return [
    b?.avg_points != null && b.avg_total != null
      ? (() => {
          // Foundation rule 1.3.14: the % is the shown fraction's, so «3 / 8» never sits beside «40%».
          const shown = Math.round(b.avg_points), of = Math.round(b.avg_total);
          return { label: "متوسط الكويزات", value: String(shown), unit: ` / ${of}`, note: `${of ? Math.round((shown / of) * 100) : 0}% في المتوسط` };
        })()
      : { label: "متوسط الكويزات", value: "—", note: "لسه ما حليتش كويز" },
    { label: "كويزات اتحلت", value: String(b?.quizzes_done ?? 0), note: `من ${b?.quizzes_total ?? 0} كويز في البيزكس` },
    { label: "دروس خلصتها", value: String(b?.lessons_done ?? 0), unit: ` / ${b?.lessons_total ?? 0}`, note: lessonsLeftText(left).replace("فاضلك", "فاضل") },
    attendanceKpi(data.attendance),
    pointsKpi(data.points),
  ];
}

/** Last minus first value of the trend; null with fewer than two results. */
function change(data: AnalyticsOut): number | null {
  const first = data.trend[0];
  const last = data.trend[data.trend.length - 1];
  return first && last && data.trend.length > 1 ? last.value - first.value : null;
}

/** "↑ 26% من أول كويز" / "↓ 40 نقطة من أول موك"; null with fewer than two results. */
export function trendNote(data: AnalyticsOut): { text: string; up: boolean } | null {
  const diff = change(data);
  if (diff === null) return null;
  const what = data.stage === "advanced" ? `${Math.abs(diff)} نقطة من أول موك` : `${Math.abs(diff)}% من أول كويز`;
  if (diff === 0) return { text: data.stage === "advanced" ? "زي أول موك" : "زي أول كويز", up: true };
  return { text: `${diff > 0 ? "↑" : "↓"} ${what}`, up: diff > 0 };
}

/** The dark side card's closing line. */
export function sideNote(data: AnalyticsOut): string {
  if (data.stage === "basics") {
    // Foundation rule 1.3.6: «خلصت البيزكس» only once every Basics lesson is watched.
    const finished = !!data.basics && data.basics.lessons_total > 0 && data.basics.lessons_done >= data.basics.lessons_total;
    if (data.current_stage === "advanced") {
      return finished
        ? "خلصت البيزكس · نتايجه فاضلة هنا ترجعلها وقت ما تحب"
        : "دروس البيزكس فاضلة هنا مراجعة، كمّلها وقت ما تحب";
    }
    return "لما تخلص البيزكس، الدكتورة بتنقلك لجروب أدفانسد";
  }
  const diff = change(data);
  if (diff === null) return data.trend.length ? "كمّل الموك الجاية عشان تشوف تقدمك" : "أول موك هتحله هيظهر هنا";
  if (diff > 0) return `زوّدت ${diff} نقطة من أول موك`;
  if (diff < 0) return "راجع أضعف دروسك قبل الموك الجاية";
  return "ثابت على نفس السكور · زوّد شوية في أضعف دروسك";
}

/** Strongest and weakest lessons, never the same lesson in both lists. A lesson under 50% is never
 *  among the strongest (foundation rule 1.3.5), so that list can be empty. */
export function topAndLow(lessons: AnalyticsLesson[]): { top: AnalyticsLesson[]; low: AnalyticsLesson[] } {
  const sorted = [...lessons].sort((a, b) => b.percentage - a.percentage || a.title.localeCompare(b.title));
  const n = sorted.length;
  return {
    top: sorted.slice(0, Math.min(3, Math.ceil(n / 2))).filter((l) => isStrong(l.percentage)),
    low: sorted.slice(n - Math.min(3, Math.floor(n / 2))).reverse(),
  };
}

/** Y range of the trend chart. Percentages always run 0–100 (ticks 0/25/50/75/100, design v2 Main,
 *  PHASE-R R5.5). Scaled scores end at the scale's top and step down in four round steps (50, 100,
 *  150, 200…) far enough to hold the lowest value: 620 → 600–800, 420 → 400–800. */
export function chartDomain(stage: AnalyticsStage, values: number[], max: number): [number, number] {
  if (stage !== "advanced") return [0, 100];
  const lowest = values.length ? Math.min(...values) : max;
  for (const step of [50, 100, 150, 200, 250, 300, 400, 500]) {
    if (max - 4 * step <= lowest && max - 4 * step >= 0) return [max - 4 * step, max];
  }
  return [0, max];
}

/** Five ticks, bottom to top: the domain in quarters. */
export function chartTicks([low, high]: [number, number]): number[] {
  return [0, 1, 2, 3, 4].map((i) => low + ((high - low) / 4) * i);
}

/** A line's y at x, read off its points (sorted by x); null outside the line. */
export function lineYAt(points: { x: number; y: number }[], x: number): number | null {
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    if (a.x === x) return a.y;
    const b = points[i + 1];
    if (b && a.x < x && x < b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  }
  return null;
}

/** Where a point's value label goes so it never sits on a line (R5.5): above, unless a line runs
 *  through the space above the point or there's no room there; then below. `near` holds the lines'
 *  y values around the point (the main line at the label's edges, the dashed line). */
export function labelSide(cy: number, near: number[], top: number, bottom: number, height = 18, gap = 8): "above" | "below" {
  const hits = (from: number, to: number) => near.filter((y) => y >= from && y <= to).length;
  const above = cy - gap - height >= top ? hits(cy - gap - height, cy - gap / 2) : Infinity;
  const below = cy + gap + height <= bottom ? hits(cy + gap / 2, cy + gap + height) : Infinity;
  return below < above ? "below" : "above";
}

/** Bar heights (0–100) for the weekly activity; an empty week keeps a sliver. */
export function weekBars(weeks: AnalyticsWeek[]): number[] {
  const most = Math.max(0, ...weeks.map((w) => w.answered));
  return weeks.map((w) => (most ? Math.max(4, Math.round((w.answered / most) * 100)) : 4));
}
