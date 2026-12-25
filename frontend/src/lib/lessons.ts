import { lessonPair, pairBackground } from "@/lib/object-palette";
import type { LessonCard } from "@/lib/types";

/** Video time as the design writes it: 4:07, 1:02:09. */
export function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** The line under «الدروس». `gain` is a lesson's points (R3); null while points are off. */
export function seenLine(seen: number, total: number, gain: number | null): string {
  if (total === 0) return "";
  if (seen >= total) return "خلصت كل الدروس";
  return `شفت ${seen} من ${total}` + (gain ? `، وكل درس جديد بـ ${gain} نقطة` : "");
}

export interface CardView {
  heading: string;
  topic: string | null;
  state: string;
  /** The tag on the cover: "+20 نقطة" / stamp "خدت الـ 20 ✓"; null when the lesson gives no points. */
  tag: string | null;
  stamp: boolean;
  button: string;
  buttonAria: string;
  progressAria: string;
  ribbon: boolean;
}

/**
 * A lesson's name as the design writes it: "Lesson 3" big, its topic under it ("Lesson 3 ·
 * Quadratics" on the lesson page). A title that is already "Lesson 3…" is used as is.
 */
export function lessonName(number: number, title: string): { heading: string; topic: string | null; full: string } {
  const clean = title.trim();
  if (/^lesson\s*\d+\b/i.test(clean)) return { heading: clean, topic: null, full: clean };
  return { heading: `Lesson ${number}`, topic: clean || null, full: clean ? `Lesson ${number} · ${clean}` : `Lesson ${number}` };
}

/** One notebook's words (design v2 Lessons: new / mid / done). */
export const NO_RECORDING = "التسجيل لسه ما نزلش";

export function cardView(card: LessonCard, gain: number | null): CardView {
  // Foundation rule 1.3.7: with no video it can't be watched, complete or pay points.
  if (!card.has_video) {
    const name = lessonName(card.number, card.title);
    return {
      heading: name.heading, topic: name.topic, state: NO_RECORDING, tag: null, stamp: false, button: "افتح الدرس",
      buttonAria: `افتح الدرس: ${[name.heading, name.topic].filter(Boolean).join("، ")}، ${NO_RECORDING}`,
      progressAria: NO_RECORDING, ribbon: false,
    };
  }
  const done = card.state === "done";
  const mid = card.state === "mid";
  const button = done ? "شوفه تاني" : mid ? "كمّل الدرس" : "شوف الدرس";
  // Done: what it actually paid (0 for a lesson finished before points existed). Not done: today's value.
  const tag = done ? (card.paid > 0 ? `خدت الـ ${card.paid} ✓` : null) : card.counts && gain ? `+${gain} نقطة` : null;
  const name = lessonName(card.number, card.title);
  return {
    heading: name.heading,
    topic: name.topic,
    state: done ? "اتشاف" : mid ? `واقف عند ${clock(card.position_s)}` : "جديد",
    tag,
    stamp: done,
    button,
    buttonAria: `${button}: ${[name.heading, name.topic].filter(Boolean).join("، ")}`,
    progressAria: `شفت ${card.percent}%`,
    ribbon: mid,
  };
}

/** The pill next to the lesson title on the lesson page. */
export function prizeLabel(opts: { tracked: boolean; completed: boolean; isReview: boolean; gain: number | null; paid?: number }): string | null {
  if (opts.isReview) return "مراجعة";
  if (!opts.tracked) return null;
  if (opts.completed) return opts.paid ? "نقط الدرس ده معاك" : "اتشاف ✓";
  return opts.gain ? `شوفه للآخر وخد ${opts.gain} نقطة` : null;
}

/** Playback speeds (brief R2.11: 0.75×–2×); the button steps through them. */
export const SPEEDS = [1, 1.25, 1.5, 2, 0.75] as const;

export function nextSpeed(rate: number): number {
  const i = SPEEDS.indexOf(rate as (typeof SPEEDS)[number]);
  return SPEEDS[(i + 1) % SPEEDS.length] ?? 1;
}

export function speedLabel(rate: number): string {
  return `${rate}x`;
}

/** A first watch can't seek past what she has watched (brief R2.15); after completion, anywhere. */
export function seekLimit(target: number, reached: number, completed: boolean): number {
  if (completed) return target;
  return Math.min(target, reached);
}

/**
 * How far she got by playing (not seeking): the furthest point reached by small forward steps of
 * the playhead. `timeupdate` fires about every 250 ms, so a bigger step is a seek.
 */
export function advanceReached(reached: number, previous: number, current: number): number {
  const step = current - previous;
  if (step < 0 || step > 3 || previous > reached + 1) return reached;
  return Math.max(reached, current);
}

/** The YouTube video id of an embed URL the API gave (…/embed/<id>). */
export function youtubeId(embedUrl: string | null): string | null {
  if (!embedUrl) return null;
  const match = embedUrl.match(/\/embed\/([A-Za-z0-9_-]{6,20})(?:[?#/]|$)/);
  return match?.[1] ?? null;
}

/** The watermark: student code · name · date (SECURITY.md B4). */
export function watermarkText(code: string | null | undefined, name: string | null | undefined, today: Date): string {
  const date = `${String(today.getDate()).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}`;
  // The name is isolated (FSI … PDI) so an Arabic name doesn't pull the date to its other side.
  return [code, name ? `\u2068${name}\u2069` : null, date].filter(Boolean).join(" · ");
}

/** The notebook cover / player background of lesson `number` (design v2 Lessons `duo`). */
export function coverGradient(number: number): string {
  return pairBackground(lessonPair(number));
}
