// The design v2 objects' small rules (components/objects): the score chip fills, a box's folder
// tabs, an exam paper's colours. Pure, unit-tested with node:test.

import { OBJECT_PAIRS, type ObjectPair } from "@/lib/object-palette";

/** Score chip fills on paper (design `fill`): green ≥ 80, amber 50–79, red < 50; grey before any score.
 *  Dark ink on all four. */
export function scoreFill(percent: number | null | undefined): string {
  if (percent === null || percent === undefined) return "#E4DCEB";
  return percent >= 80 ? "#7BE3B0" : percent >= 50 ? "#FFC861" : "#FF9384";
}

/** "72%", or "—" before any score. */
export function percentLabel(percent: number | null | undefined): string {
  return percent === null || percent === undefined ? "—" : `${Math.round(percent)}%`;
}

const TAB_HEIGHTS = [50, 40, 56, 44, 36, 52, 42, 48] as const;
export const BOX_TABS_MAX = TAB_HEIGHTS.length;

/** One folder tab rising out of a group box per member, at most eight (design `tabs`). */
export function boxTabs(members: number, pair: ObjectPair): { height: number; background: string }[] {
  const n = Math.max(0, Math.min(BOX_TABS_MAX, Math.trunc(members)));
  return Array.from({ length: n }, (_, i) => ({
    height: TAB_HEIGHTS[i]!,
    background: i % 2 ? `color-mix(in srgb, ${pair.front} 68%, #FFFFFF)` : pair.front,
  }));
}

export type ExamKind = "quiz" | "mock";

/** The exam paper's top edge and kind chip (design Exams: Quiz teal, Mock magenta), fixed pairs. */
export function examKindColor(kind: ExamKind): string {
  return (kind === "mock" ? OBJECT_PAIRS[2] : OBJECT_PAIRS[3])!.front;
}

export type PaperAction = "go" | "done" | "quiet";

/** The paper's button: «ابدأ» / «كمّل» in the accent, a finished one dark, a locked or later one outlined. */
export function paperActionClass(action: PaperAction): string {
  switch (action) {
    case "go":
      return "border-accent bg-accent text-on-accent";
    case "done":
      return "border-obj-paper-ink bg-obj-paper-ink text-white";
    default:
      return "border-obj-paper-line bg-transparent text-obj-paper-muted";
  }
}

/** The direction to set on a name or title that mixes scripts: right-to-left as soon as it has an Arabic
 *  letter («EST بيزكس · السبت» reads like the design), left-to-right for a Latin-only one («Quiz · Functions»),
 *  so a long one is cut at its end, not its start. */
export function textDir(text: string): "rtl" | "ltr" {
  return /[\u0600-\u06FF]/.test(text) ? "rtl" : "ltr";
}
