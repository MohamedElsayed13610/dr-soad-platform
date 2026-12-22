// «أخطائي» rules (SPEC §7, design Student-Mistakes).
import type { MistakeItem, MistakeLesson } from "@/lib/types";

export const DEFAULT_COUNT = 10;
export const MAX_COUNT = 50; // the API's limit for one review quiz

export const headline = (open: number) => (open === 0 ? "مفيش أسئلة مستنياك" : `${open} سؤال مستنيينك تقفلهم`);

/** Questions available from the chosen lessons, and the quiz size once capped by them. */
export function available(lessons: MistakeLesson[], picked: number[]): number {
  return Math.min(MAX_COUNT, lessons.filter((l) => picked.includes(l.lesson_id)).reduce((sum, l) => sum + l.open, 0));
}

export const clampCount = (count: number, max: number) => (max <= 0 ? 0 : Math.max(1, Math.min(count, max)));

/** Chip toggle that never leaves the selection empty while there are lessons to pick. */
export function toggle(picked: number[], id: number): number[] {
  if (!picked.includes(id)) return [...picked, id];
  return picked.length > 1 ? picked.filter((x) => x !== id) : picked;
}

/** The design groups the cards by lesson, in the lessons' order (most questions first). */
export function groupByLesson(lessons: MistakeLesson[], items: MistakeItem[]) {
  return lessons
    .map((lesson) => ({ lesson, items: items.filter((i) => i.lesson_id === lesson.lesson_id) }))
    .filter((g) => g.items.length > 0);
}

/** "Dec EST Mock · س 24" under each card, split so a long title can be cut without losing the number. */
export function sourceParts(item: MistakeItem): { title: string; question: string } {
  if (!item.source_exam_title) return { title: "", question: "" };
  return { title: item.source_exam_title, question: item.source_position ? ` · س ${item.source_position}` : "" };
}

/** The two dots after "اتحل صح": filled for each right answer in a row. */
export const streakDots = (streak: number, needed: number) => Array.from({ length: needed }, (_, i) => i < streak);
