// The eight object colour pairs of design v2 (docs/dr-soad/PHASE-R.md R5.2): folders, group boxes,
// notebooks, file headers and the parent's card. Fixed in every theme, white text on both colours.
// Pure functions only, unit-tested with node:test (contrast included).

export type ObjectPair = {
  /** Front colour: the object's face, and its text colour on a light page. */
  front: string;
  /** Deep colour: the glow in the corner, tabs and edges. */
  deep: string;
  /** Text / mark colour for this pair on a dark page (design `lite ? c[1] : c[0]`). */
  inkDark: string;
  /** Its name in the group form's colour picker. */
  name: string;
};

/** In the order groups take them (design v2 Main: groups G, then PALS for new ones). */
export const OBJECT_PAIRS: readonly ObjectPair[] = [
  { front: "#0C8060", deep: "#0A4F6B", inkDark: "#45DBA9", name: "أخضر" },
  { front: "#2A52D9", deep: "#3A1D9A", inkDark: "#8FA8FF", name: "أزرق" },
  { front: "#B02A7E", deep: "#5F1C8A", inkDark: "#F29BD4", name: "فوشيا" },
  { front: "#0A7C92", deep: "#123E82", inkDark: "#58D0E4", name: "تركواز" },
  { front: "#C2510A", deep: "#8E1838", inkDark: "#FFA95C", name: "برتقاني" },
  { front: "#6A41D4", deep: "#3F2196", inkDark: "#B9A1FF", name: "بنفسجي" },
  { front: "#C22D4B", deep: "#7C1A5A", inkDark: "#FF9C87", name: "أحمر" },
  { front: "#2F7A2A", deep: "#1F5A3A", inkDark: "#A6E36A", name: "زيتوني" },
];

export const OBJECT_PAIR_COUNT = OBJECT_PAIRS.length;

/** Lesson notebooks run through the same pairs in design v2 Lessons' own order (orange 4th, teal 5th). */
const LESSON_ORDER = [0, 1, 2, 4, 3, 5, 6, 7] as const;

function wrap(i: number, n: number): number {
  return ((Math.trunc(i) % n) + n) % n;
}

/** A group's pair from its `color_key` (0–7); anything else wraps, a missing key is the first pair. */
export function groupPair(colorKey: number | null | undefined): ObjectPair {
  return OBJECT_PAIRS[wrap(colorKey ?? 0, OBJECT_PAIR_COUNT)]!;
}

/** The pair of lesson `number` (1-based, its order in the stage). */
export function lessonPair(number: number): ObjectPair {
  return OBJECT_PAIRS[LESSON_ORDER[wrap(number - 1, LESSON_ORDER.length)]!]!;
}

/** The two-tone blend every object uses (design `duo`). */
export function pairBackground(pair: ObjectPair): string {
  return `radial-gradient(ellipse at 4% 125%, ${pair.deep} 0%, ${pair.deep} 34%, transparent 82%), ${pair.front}`;
}

/** Progress bars inside an object (design `bar`). */
export function pairBar(pair: ObjectPair): string {
  return `linear-gradient(90deg, ${pair.deep}, ${pair.front} 75%)`;
}

/** CSS variables for an object, so its children can use `var(--obj-front)` etc. in both themes. */
export function pairVars(pair: ObjectPair): Record<"--obj-front" | "--obj-deep" | "--obj-ink-dark" | "--obj-bg", string> {
  return { "--obj-front": pair.front, "--obj-deep": pair.deep, "--obj-ink-dark": pair.inkDark, "--obj-bg": pairBackground(pair) };
}
