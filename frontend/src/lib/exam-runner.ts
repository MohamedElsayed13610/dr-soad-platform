// Exam screen wording and small rules (design Exam, SPEC §6.3).
import type { CourseStage } from "@/lib/courses";
import type { ExamKind } from "@/lib/types";

const STAGE: Record<CourseStage, string> = { basics: "البيزكس", advanced: "الأدفانسد" };
const KIND: Record<ExamKind, string> = { basic: "كويز", mock: "موك", practice: "مراجعة أخطائي", challenge: "تحدي الأسبوع" };

/** "البيزكس · كويز" above the exam title. */
export function examSubtitle(stage: CourseStage | null, kind: ExamKind): string {
  return [stage ? STAGE[stage] : null, KIND[kind]].filter(Boolean).join(" · ");
}

export const questionLabel = (index: number, total: number) => `سؤال ${index + 1} من ${total}`;

export const answeredLabel = (answered: number, total: number) => `حلّيت ${answered} · فاضل ${Math.max(0, total - answered)}`;

/** Remaining time as "mm:ss", or "h:mm:ss" from an hour up. Never negative. */
export function clockParts(ms: number): string[] {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? [String(h), pad(m), pad(s)] : [pad(m), pad(s)];
}

export type BeadState = "current" | "done" | "todo";

export function beadState(current: boolean, answered: boolean): BeadState {
  return current ? "current" : answered ? "done" : "todo";
}

/** Text in the "سلّم" confirmation: what's still empty and what she marked for review. */
export function submitSummary(unanswered: number, flagged: number): string {
  const parts = [];
  if (unanswered) parts.push(`لسه ${unanswered} سؤال من غير إجابة`);
  if (flagged) parts.push(`${flagged} متعلّمين «راجعه بعدين»`);
  const lead = parts.length ? `${parts.join(" و")}. ` : "";
  return `${lead}مش هينفع ترجع بعد التسليم.`;
}

/** Keyboard: A–D pick, arrows move (RTL: left = next). Returns null for keys the exam ignores. */
export function keyAction(key: string): { pick: string } | { move: 1 | -1 } | null {
  const upper = key.length === 1 ? key.toUpperCase() : key;
  if (["A", "B", "C", "D"].includes(upper)) return { pick: upper };
  if (key === "ArrowLeft") return { move: 1 };
  if (key === "ArrowRight") return { move: -1 };
  return null;
}
