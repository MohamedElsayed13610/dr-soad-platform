// Result report rules (SPEC §6.4, design Result). Pure, unit tested.
import type { AttemptReport, ReportLesson } from "@/lib/types";

export type Level = "mastered" | "work" | "improve";

/** Mastered 80%+, Needs work 50–79%, Needs improvement under 50% (design Result). */
export function level(pct: number): Level {
  return pct >= 80 ? "mastered" : pct >= 50 ? "work" : "improve";
}

export const LEVEL_LABEL: Record<Level, string> = { mastered: "Mastered", work: "Needs work", improve: "Needs improvement" };

/** Word under the ring. The design has the top three; "Keep going" covers the rest. */
export function gradeWord(pct: number): string {
  return pct >= 90 ? "Excellent" : pct >= 80 ? "Very good" : pct >= 60 ? "Good" : "Keep going";
}

/** Sticker next to her photo. */
export function stickerText(pct: number): string {
  return pct >= 90 ? "خد قلبي" : pct >= 50 ? "برافو عليك" : "المرة الجاية أحسن";
}

export type BadgeTone = "gold" | "violet" | "sky" | "mint" | "pink" | "rose";
export interface Badge {
  text: string;
  tone: BadgeTone;
}

/** Strongest lesson first, ties keep exam order. */
export function byStrength(lessons: ReportLesson[]): ReportLesson[] {
  return [...lessons].sort((a, b) => b.percentage - a.percentage);
}

/** Earned badges only (SPEC §6.4), in the design's order and colours. */
export function badges(r: AttemptReport): Badge[] {
  const out: Badge[] = [];
  const strongest = byStrength(r.lessons)[0];
  if (r.percentage >= 90) out.push({ text: "Excellent!", tone: "gold" });
  if (r.percentage >= 85) out.push({ text: "High scorer", tone: "violet" });
  if (r.exam_average !== null && r.percentage > r.exam_average) out.push({ text: "Above average", tone: "sky" });
  if (r.skipped === 0 && r.total > 0) out.push({ text: "No skips", tone: "mint" });
  if (strongest && level(strongest.percentage) === "mastered") out.push({ text: `${strongest.name} Pro`, tone: "pink" });
  if (r.lessons.some((l) => l.total > 0 && l.correct === l.total)) out.push({ text: "Perfect lesson", tone: "rose" });
  return out;
}

export type InsightTone = "info" | "success" | "danger" | "violet";
export interface Insight {
  text: string;
  tone: InsightTone;
}

export function insights(r: AttemptReport): Insight[] {
  const ranked = byStrength(r.lessons);
  const strongest = ranked[0];
  const weakest = ranked[ranked.length - 1];
  const out: Insight[] = [{ text: `جاوبت ${r.correct} من ${r.total} صح (${r.percentage}%)`, tone: "info" }];
  if (strongest && strongest.percentage > 0) out.push({ text: `أقوى درس: ${strongest.name} (${strongest.percentage}%)`, tone: "success" });
  if (weakest && weakest !== strongest && weakest.percentage < 100) {
    out.push({ text: `محتاج تراجع: ${weakest.name} (${weakest.percentage}%)`, tone: "danger" });
  }
  out.push({
    text: r.scaled_score !== null ? `السكور التقديري: ${r.scaled_score} / ${r.scaled_max}` : `درجتك: ${r.score_points} / ${r.total_points}`,
    tone: "violet",
  });
  return out;
}

/** Big number in the header and the score card: scaled for mocks, points for Basics. */
export function bigScore(r: AttemptReport) {
  if (r.scaled_score !== null) {
    return {
      num: String(r.scaled_score),
      of: ` / ${r.scaled_max}`,
      caption: `${r.score_points} / ${r.total_points} نقطة`,
      title: "السكور التقديري",
      bar: (r.scaled_score - r.scaled_base) / (r.scaled_max - r.scaled_base),
      min: String(r.scaled_base),
      max: String(r.scaled_max),
      formula: `${r.correct} صح × ${r.scaled_per_correct} + ${r.scaled_base} = ${r.scaled_score}`,
    };
  }
  return {
    num: String(r.score_points),
    of: ` / ${r.total_points}`,
    caption: "نقطة",
    title: "النقط",
    bar: r.total_points ? r.score_points / r.total_points : 0,
    min: "0",
    max: String(r.total_points),
    formula: `${r.correct} سؤال صح من ${r.total}`,
  };
}

/** Best (60%+, strongest first) and worst (under 60%, weakest first) lesson bars. */
export function bestAndWorst(lessons: ReportLesson[]) {
  const ranked = byStrength(lessons);
  return { best: ranked.filter((l) => l.percentage >= 60), worst: ranked.filter((l) => l.percentage < 60).reverse() };
}

/** Every lesson under 100%, weakest first. */
export function toImprove(lessons: ReportLesson[]): ReportLesson[] {
  return byStrength(lessons).filter((l) => l.percentage < 100).reverse();
}

export function groupByLevel(lessons: ReportLesson[]): Record<Level, ReportLesson[]> {
  const out: Record<Level, ReportLesson[]> = { mastered: [], work: [], improve: [] };
  for (const l of byStrength(lessons)) out[level(l.percentage)].push(l);
  return out;
}

/** One cell per question, correct first (design: "كل خانة في الشريط = سؤال"). */
export function lessonCells(l: ReportLesson): ("correct" | "miss")[] {
  return [...Array<"correct">(l.correct).fill("correct"), ...Array<"miss">(l.total - l.correct).fill("miss")];
}

export const correctOf = (l: ReportLesson) => `${l.correct} صح من ${l.total}`;
export const rightWrong = (l: ReportLesson) => `${l.correct} صح · ${l.total - l.correct} غلط`;

export function shareText(r: AttemptReport, brand: string): string {
  const score = r.scaled_score !== null ? `${r.scaled_score} / ${r.scaled_max}` : `${r.percentage}%`;
  return `جبت ${score} في «${r.exam_title}» مع ${brand}`;
}
