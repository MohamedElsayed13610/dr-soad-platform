// Score thresholds and status colours for every analytics screen (docs/dr-soad/SPEC.md §2).
// Mirrors backend/app/core/thresholds.py. Status colours never follow the theme.

export const MASTERED_MIN_PERCENT = 80;
export const NEEDS_WORK_MIN_PERCENT = 50;
export const BEST_TOPIC_MIN_PERCENT = 60;

export type LessonLevel = "mastered" | "needs_work" | "needs_improvement";

export const LEVEL_LABEL: Record<LessonLevel, string> = {
  mastered: "Mastered",
  needs_work: "Needs work",
  needs_improvement: "Needs improvement",
};

export const STATUS_COLORS: Record<LessonLevel, { solid: string; soft: string; text: string }> = {
  mastered: { solid: "#2FB572", soft: "#E6F5EC", text: "#17663C" },
  needs_work: { solid: "#E9A23B", soft: "#FFF5E0", text: "#8A5A00" },
  needs_improvement: { solid: "#E5534B", soft: "#FDEDEB", text: "#9B2C22" },
};

export function lessonLevel(percent: number): LessonLevel {
  if (percent >= MASTERED_MIN_PERCENT) return "mastered";
  if (percent >= NEEDS_WORK_MIN_PERCENT) return "needs_work";
  return "needs_improvement";
}

export function isBestTopic(percent: number): boolean {
  return percent >= BEST_TOPIC_MIN_PERCENT;
}
