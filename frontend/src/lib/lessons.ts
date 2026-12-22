// Pure helpers for the lessons page (design Student-Lessons, SPEC §13); unit-tested in unit/lessons.test.ts.
import type { StudentSection } from "@/lib/types";

export type LessonState = "done" | "current" | "todo";

export interface OutlineItem {
  id: number;
  title: string;
  minutes: number;
  n: number;
  state: LessonState;
}

export interface Outline {
  sections: { id: number; title: string; done: number; total: number; items: OutlineItem[] }[];
  total: number;
  completed: number;
  percent: number;
  remainingMinutes: number;
  current: { section: string; n: number } | null;
}

/** Sections with lessons numbered across the course, done / watching / not started, and totals. */
export function courseOutline(sections: StudentSection[], currentId: number | null): Outline {
  let n = 0;
  let current: Outline["current"] = null;
  const out = sections.map((sec) => {
    const items = sec.lessons.map((l) => {
      n += 1;
      if (l.id === currentId) current = { section: sec.title, n };
      const state: LessonState = l.id === currentId ? "current" : l.completed ? "done" : "todo";
      return { id: l.id, title: l.title, minutes: l.duration_minutes, n, state };
    });
    return { id: sec.id, title: sec.title, done: sec.lessons.filter((l) => l.completed).length, total: sec.lessons.length, items };
  });
  const all = sections.flatMap((s) => s.lessons);
  const completed = all.filter((l) => l.completed).length;
  return {
    sections: out,
    total: all.length,
    completed,
    percent: all.length ? Math.round((completed / all.length) * 100) : 0,
    remainingMinutes: all.filter((l) => !l.completed).reduce((sum, l) => sum + (l.duration_minutes || 0), 0),
    current,
  };
}

/** "فاضل حوالي ساعتين" (design header), rounded to half hours above an hour. */
export function remainingLabel(minutes: number): string {
  if (minutes <= 0) return "خلّصت كل الدروس";
  if (minutes < 60) return `فاضل حوالي ${minutes} دقيقة`;
  const halves = Math.round(minutes / 30);
  const hours = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  const h = hours === 1 ? "ساعة" : hours === 2 ? "ساعتين" : hours <= 10 ? `${hours} ساعات` : `${hours} ساعة`;
  return `فاضل حوالي ${h}${half ? " ونص" : ""}`;
}

/** "45 دقيقة · بتتفرج عليه" (design lesson meta). */
export function lessonMeta(item: Pick<OutlineItem, "minutes" | "state">): string {
  const time = item.minutes ? `${item.minutes} دقيقة` : "";
  return [time, item.state === "current" ? "بتتفرج عليه" : ""].filter(Boolean).join(" · ");
}
