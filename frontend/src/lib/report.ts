// The exam report's rules (PHASE-R R6, design v2 Exams `report`; SPEC §6.4). Pure, unit tested
// (unit/report.test.ts).
import { cairoDate } from "@/lib/cairo-time";
import { scoreFill } from "@/lib/objects";
import { isStrong } from "@/lib/thresholds";
import type { AttemptReport, Difficulty, QuestionResult, ReportLesson, ReportQuestion } from "@/lib/types";

export type ReportAudience = "student" | "admin";

/** The chip under the big number and the line under the title (design `level` / `note`). */
export function reportLevel(pct: number): { word: string; note: string } {
  if (pct >= 80) return { word: "متفوق", note: "شغل عالي، كمّل كده." };
  if (pct >= 50) return { word: "ماشي كويس", note: "قريب. راجع الغلطات وهتعدّي الـ 80." };
  return { word: "محتاج مراجعة", note: "محتاجة قعدة مراجعة، ابدأ بالأخطاء." };
}

/** "Quiz · Quadratics"; a title that already starts with its kind keeps it once. */
export function reportTitle(r: Pick<AttemptReport, "exam_kind" | "exam_title">): string {
  const kind = r.exam_kind === "mock" ? "Mock" : "Quiz";
  return r.exam_title.toLowerCase().startsWith(kind.toLowerCase()) ? r.exam_title : `${kind} · ${r.exam_title}`;
}

export const reportDate = (r: Pick<AttemptReport, "submitted_at">) =>
  r.submitted_at ? `تقرير الامتحان · ${cairoDate(r.submitted_at)}` : "تقرير الامتحان";

/** "11:40 من 15 دقيقة". */
export function timeUsed(seconds: number, minutes: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} من ${minutes} دقيقة`;
}

/** The hero's facts: time, rank and average in her group. Rank and average only with someone to
 *  compare with (two or more in the group). */
export function reportFacts(r: AttemptReport, audience: ReportAudience): { name: string; value: string }[] {
  const own = audience === "student";
  const out: { name: string; value: string }[] = [];
  if (r.time_used_s && r.duration_minutes) out.push({ name: own ? "وقتك" : "الوقت", value: timeUsed(r.time_used_s, r.duration_minutes) });
  if (r.group_size != null && r.group_size >= 2 && r.group_rank != null) {
    out.push({ name: own ? "ترتيبك في الجروب" : "الترتيب في الجروب", value: `${r.group_rank} من ${r.group_size}` });
    if (r.group_average != null) out.push({ name: "متوسط الجروب", value: `${r.group_average}%` });
  }
  return out;
}

/** The big number: the percentage, or a mock's scaled score out of the scale's top. */
export function bigNumber(r: AttemptReport): { num: string; of: string } {
  return r.scaled_score !== null ? { num: String(r.scaled_score), of: ` / ${r.scaled_max}` } : { num: `${r.percentage}%`, of: "" };
}

/** A mock's scaled-score block (SPEC §6.2), kept on top of its report; null for every other exam. */
export function scaledBlock(r: AttemptReport) {
  if (r.scaled_score === null) return null;
  return {
    bar: (r.scaled_score - r.scaled_base) / (r.scaled_max - r.scaled_base),
    min: String(r.scaled_base),
    max: String(r.scaled_max),
    formula: `${r.correct} صح × ${r.scaled_per_correct} + ${r.scaled_base} = ${r.scaled_score}`,
  };
}

/** Result fills on every surface (design: green, coral, amber), dark ink on each. */
export const RESULT_FILL: Record<QuestionResult, string> = { correct: "#7BE3B0", wrong: "#FF9384", skipped: "#FFC861" };
export const RESULT_WORD: Record<QuestionResult, string> = { correct: "صح", wrong: "غلط", skipped: "متساب" };

/** «صح وغلط»: the three counts, in the bar's order. */
export function resultParts(r: Pick<AttemptReport, "correct" | "wrong" | "skipped">) {
  return [
    { key: "correct" as const, name: "صح", count: r.correct, fill: RESULT_FILL.correct },
    { key: "wrong" as const, name: "غلط", count: r.wrong, fill: RESULT_FILL.wrong },
    { key: "skipped" as const, name: "من غير إجابة", count: r.skipped, fill: RESULT_FILL.skipped },
  ];
}

export const resultBarLabel = (r: Pick<AttemptReport, "correct" | "wrong" | "skipped">) =>
  `${r.correct} صح، ${r.wrong} غلط، ${r.skipped} من غير إجابة`;

/** One row of «بالصعوبة» or «مستواك في أجزاء الدرس»: "6 من 10", its width and its fill. */
export interface Share {
  name: string;
  value: string;
  percent: number;
  fill: string;
}

function share(name: string, good: number, all: number): Share {
  const percent = all ? Math.round((good * 100) / all) : 0;
  return { name, value: `${good} من ${all}`, percent, fill: scoreFill(percent) };
}

export const DIFFICULTY_WORD: Record<Difficulty, string> = { easy: "سهل", medium: "متوسط", hard: "صعب" };

/** Easy, medium, hard: only the levels the exam has. */
export function byDifficulty(questions: Pick<ReportQuestion, "difficulty" | "result">[]): Share[] {
  return (["easy", "medium", "hard"] as const).flatMap((level) => {
    const qs = questions.filter((q) => (q.difficulty ?? "medium") === level);
    return qs.length ? [share(DIFFICULTY_WORD[level], qs.filter((q) => q.result === "correct").length, qs.length)] : [];
  });
}

/** Every lesson (or topic) in the exam's order. */
export const byTopic = (lessons: ReportLesson[]): Share[] => lessons.map((l) => share(l.name, l.correct, l.total));

/** «أهم الملاحظات»: the strongest part, the weakest, and the skipped questions. A lesson name goes
 *  in `name` so it can sit left-to-right inside the Arabic line. */
export interface Note {
  title: string;
  text: string;
  name?: string;
  fill: string;
}

export function reportNotes(r: Pick<AttemptReport, "lessons" | "skipped">): Note[] {
  const topics = byTopic(r.lessons);
  const out: Note[] = [];
  const best = [...topics].sort((a, b) => b.percent - a.percent)[0];
  const worst = [...topics].sort((a, b) => a.percent - b.percent)[0];
  const strong = best && isStrong(best.percent) ? best : null; // foundation rule 1.3.5
  if (strong) out.push({ title: "أقوى جزء", text: strong.value, name: strong.name, fill: RESULT_FILL.correct });
  if (worst && worst !== strong && worst.percent < 100) out.push({ title: "محتاج مراجعة", text: worst.value, name: worst.name, fill: RESULT_FILL.wrong });
  out.push(
    r.skipped
      ? { title: "أسئلة متسابة", text: `${r.skipped}، جاوب حتى لو مش متأكد`, fill: RESULT_FILL.skipped }
      : { title: "ولا سؤال متساب", text: "جاوبت على كل الأسئلة", fill: RESULT_FILL.correct },
  );
  return out;
}

/** One line of «راجع إجاباتك»: the level, both answers, the result word, and whether the
 *  explanation shows (every question that wasn't right, when it has one). */
export function questionRow(q: ReportQuestion) {
  const label = (id: number | null) => (id === null ? "" : (q.choices.find((c) => c.id === id)?.label ?? ""));
  const mine = label(q.selected_choice_id);
  const right = label(q.correct_choice_id);
  const answer = !mine ? (right ? `الصح ${right}` : "") : q.result === "correct" || !right ? `إجابتك ${mine}` : `إجابتك ${mine} · الصح ${right}`;
  return {
    sub: `سؤال ${DIFFICULTY_WORD[q.difficulty ?? "medium"]}`,
    answer,
    word: RESULT_WORD[q.result],
    fill: RESULT_FILL[q.result],
    explain: q.result !== "correct",
  };
}

export function shareText(r: AttemptReport, brand: string): string {
  const score = r.scaled_score !== null ? `${r.scaled_score} / ${r.scaled_max}` : `${r.percentage}%`;
  return `جبت ${score} في «${r.exam_title}» مع ${brand}`;
}
