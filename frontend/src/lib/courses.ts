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
