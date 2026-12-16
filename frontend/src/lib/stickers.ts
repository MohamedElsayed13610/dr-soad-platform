// Miss Soad stickers (SPEC §4, design Student-Home): the cutout of Dr. Soad on a coloured disc with a
// tilted name tag. Names and thresholds come from the API (settings); the look is per position.
export const STICKER_LOOK: ReadonlyArray<{ bg: string; rotate: string }> = [
  { bg: "#f3b6c6", rotate: "-6deg" }, // برافو
  { bg: "#e0577a", rotate: "4deg" }, // شاطر
  { bg: "#c77ddb", rotate: "-3deg" }, // عاش يا بطل
  { bg: "#ff8f6b", rotate: "5deg" }, // خد قلبي
  { bg: "#3a1240", rotate: "-4deg" }, // أسطورة الماث
];

export function stickerLook(index: number): { bg: string; rotate: string } {
  return STICKER_LOOK[index % STICKER_LOOK.length] ?? STICKER_LOOK[0]!;
}

/** Gold / silver / bronze for ranks 1–3, else null. */
export function medalFor(rank: number): { bg: string; fg: string } | null {
  return rank >= 1 && rank <= 3 ? (MEDALS[rank - 1] ?? null) : null;
}

/** Top three get gold / silver / bronze rank chips (SPEC §4). */
export const MEDALS: ReadonlyArray<{ bg: string; fg: string }> = [
  { bg: "#f2c46b", fg: "#5a3d00" },
  { bg: "#e3dce6", fg: "#3a1240" },
  { bg: "#f3c3a4", fg: "#6b3214" },
];

/** "↑ 2", "↓ 1", "—" (no change) or "جديد" for a student who joined this week. */
export function trendText(trend: number | null): string {
  if (trend === null) return "جديد";
  if (trend > 0) return `↑ ${trend}`;
  if (trend < 0) return `↓ ${-trend}`;
  return "—";
}

/** Result chip tone from the design's tone(): ≥ 80 green, ≥ 50 amber, else red. */
export function scoreTone(percent: number): "success" | "warning" | "danger" {
  if (percent >= 80) return "success";
  if (percent >= 50) return "warning";
  return "danger";
}
