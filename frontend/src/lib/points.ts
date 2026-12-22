/** R3 automatic points (SPEC §16 D10): «نقطي جت منين» lines and the «النقط» settings. */

import type { AcademySettingsOut, PointEvent } from "@/lib/types";

/** "+20", "−10" (a real minus sign, as the design's ±10 buttons), "0". */
export function pointsText(points: number): string {
  if (points > 0) return `+${points.toLocaleString("en-US")}`;
  if (points < 0) return `\u2212${Math.abs(points).toLocaleString("en-US")}`;
  return "0";
}

const DAY = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });

/** One line of the list: what, where from (LTR names stay whole), when, how many. */
export function historyLine(event: PointEvent): { what: string; from: string | null; when: string; points: string; up: boolean } {
  return {
    what: event.label,
    from: event.title?.trim() || null,
    when: DAY.format(new Date(event.created_at)),
    points: pointsText(event.points),
    up: event.points >= 0,
  };
}

export type PointSettingKey =
  | "points_live_on_time" | "points_live_late" | "points_live_absent"
  | "points_lesson_watch" | "points_quiz_max" | "points_mock_max";

export interface PointSettingField {
  key: PointSettingKey;
  label: string;
  hint: string;
  min: number;
  max: number;
}

/** The «النقط» tab, in the order a week goes: the session, the lesson, the exam. */
export const POINT_FIELDS: readonly PointSettingField[] = [
  { key: "points_live_on_time", label: "حضور الحصة في ميعادها", hint: "لما يدخل الحصة من المنصة قبل حد التأخير", min: 0, max: 1000 },
  { key: "points_live_late", label: "حضور متأخر", hint: "لما يدخل بعد حد التأخير", min: 0, max: 1000 },
  { key: "points_live_absent", label: "الغياب", hint: "0 يعني مفيش خصم، ولو عايزة تخصمي اكتبي رقم بالسالب", min: -1000, max: 0 },
  { key: "points_lesson_watch", label: "أول مرة يشوف الدرس للآخر", hint: "مرة واحدة بس لكل درس", min: 0, max: 1000 },
  { key: "points_quiz_max", label: "الكويز (للدرجة الكاملة)", hint: "من أول محاولة بس، على قد درجته", min: 0, max: 1000 },
  { key: "points_mock_max", label: "الموك (للدرجة الكاملة)", hint: "من أول محاولة بس، على قد درجته", min: 0, max: 1000 },
];

/** An error for one field's typed value, or null when it can be saved. */
export function pointFieldError(field: PointSettingField, raw: string): string | null {
  const text = raw.trim();
  if (!/^-?\d+$/.test(text)) return "اكتبي رقم صحيح";
  const value = Number(text);
  if (value < field.min || value > field.max) {
    return field.min < 0 ? `من ${field.min} لحد ${field.max}` : `من ${field.min} لحد ${field.max.toLocaleString("en-US")}`;
  }
  return null;
}

export type PointValues = Pick<AcademySettingsOut, PointSettingKey>;

/** A short example under the form, so the numbers mean something («أسبوع عادي»). */
export function weekExample(v: PointValues): string {
  const total = 2 * v.points_live_on_time + 3 * v.points_lesson_watch + Math.floor((80 * v.points_quiz_max + 50) / 100);
  return `مثال: حصتين في ميعادهم + 3 دروس + كويز بـ 80% = ${total.toLocaleString("en-US")} نقطة`;
}
