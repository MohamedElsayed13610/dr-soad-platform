// Course track / stage (SPEC §3). Labels use the design files' wording.
export type CourseTrack = "est" | "sat";
export type CourseStage = "basics" | "advanced";

export const TRACKS: CourseTrack[] = ["est", "sat"];
export const STAGES: CourseStage[] = ["basics", "advanced"];

export const TRACK_LABEL: Record<CourseTrack, string> = { est: "EST", sat: "SAT" };
export const STAGE_LABEL: Record<CourseStage, string> = { basics: "البيزكس", advanced: "الأدفانسد" };

export function courseTag(course: { track: CourseTrack; stage: CourseStage }): string {
  return `${TRACK_LABEL[course.track]} · ${STAGE_LABEL[course.stage]}`;
}

/** The v2 design's short stage name: «EST · بيزكس» / «SAT · أدفانسد» (same as the API's stage label). */
export const STAGE_SHORT: Record<CourseStage, string> = { basics: "بيزكس", advanced: "أدفانسد" };

export function stageLabel(track: CourseTrack, stage: CourseStage): string {
  return `${TRACK_LABEL[track]} · ${STAGE_SHORT[stage]}`;
}

/** A stage as one form value, «est:basics» (stage pickers in the exam / live forms). */
export type StageKey = `${CourseTrack}:${CourseStage}`;

export function stageKey(track: CourseTrack, stage: CourseStage): StageKey {
  return `${track}:${stage}`;
}

export function parseStageKey(key: string): { track: CourseTrack; stage: CourseStage } | null {
  const [track, stage] = key.split(":");
  if ((track === "est" || track === "sat") && (stage === "basics" || stage === "advanced")) return { track, stage };
  return null;
}
