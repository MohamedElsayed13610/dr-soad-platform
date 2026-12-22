// Reports screen (design Admin-Reports): types and pure helpers. No runtime imports (unit-tested).

export type ReportKind = "performance" | "attendance" | "parents" | "exam" | "subscriptions";
export type CellStatus = "present" | "late" | "absent" | "excused" | null;

export interface ReportGroup {
  id: number;
  name: string;
  course_title: string | null;
  stage: "basics" | "advanced" | null;
}

export interface GroupPerformance {
  group: ReportGroup;
  month: string;
  quizzes: { exam_id: number; title: string; average: number; students: number }[];
  weak_lessons: { title: string; percentage: number }[];
  students: { student_id: number; full_name: string; average: number | null; attendance: number | null; points: number; status: "excellent" | "follow_up" | "weak" | "none" }[];
}

export interface GroupAttendance {
  group: ReportGroup;
  month: string;
  sessions: { id: number; title: string; starts_at: string }[];
  rows: { student_id: number; full_name: string; cells: CellStatus[]; rate: number | null }[];
  average: number | null;
}

export interface ExamResults {
  exam_id: number;
  title: string;
  kind: "basic" | "mock" | "practice";
  group: ReportGroup | null;
  taken: number;
  average: number | null;
  rows: { student_id: number; full_name: string; student_code: string; rank: number | null; score_points: number | null; total_points: number | null; percentage: number | null; scaled: number | null; submitted_at: string | null }[];
}

export interface Subscriptions {
  month: string;
  rows: { student_id: number; full_name: string; student_code: string; group_name: string | null; phone: string; guardian_phone: string; expires_at: string | null; status: "active" | "expired" | "suspended" }[];
}

const TZ = "Africa/Cairo";
const MONTH = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", month: "long", year: "numeric" });
const YEAR_MONTH = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
const CAIRO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** "2026-11" in Cairo. */
export function cairoMonth(now: number = Date.now()): string {
  return YEAR_MONTH.format(new Date(now)).slice(0, 7);
}

/** "نوفمبر 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return MONTH.format(new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, 15)));
}

/** This month and the 11 before it, newest first. */
export function monthOptions(now: number = Date.now()): { value: string; label: string }[] {
  const [y, m] = cairoMonth(now).split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1 - i, 15));
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    return { value, label: monthLabel(value) };
  });
}

/** "1/11" column heads of the attendance grid. */
export function dayMonth(iso: string): string {
  const [, m, d] = CAIRO_DATE.format(new Date(iso)).split("-").map(Number);
  return `${d}/${m}`;
}

export const STATUS_LABEL = { excellent: "ممتاز", follow_up: "محتاج متابعة", weak: "ضعيف", none: "—" } as const;
export const CELL_LABEL: Record<Exclude<CellStatus, null>, string> = { present: "حضر", late: "اتأخر", absent: "غاب", excused: "بعذر" };

export function reportQuery(params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** تقرير ولي الأمر: one student's month (also the parent portal's التقارير tab). */
export interface MonthlyReport {
  student_id: number;
  full_name: string;
  student_code: string;
  course_title: string | null;
  group_name: string | null;
  month: string;
  attended: number;
  sessions: number;
  absences: string[];
  average_kind: "percent" | "scaled";
  average: number | null;
  exams_count: number;
  rank: number | null;
  rank_of: number | null;
  strong: string[];
  weak: string[];
  summary: string;
  exams: { title: string; kind: string; submitted_at: string | null; score_points: number; total_points: number; percentage: number; scaled: number | null }[];
  notes: { body: string; created_at: string }[];
}

export interface ParentReports {
  group: ReportGroup;
  month: string;
  rows: { report: MonthlyReport; guardian_phone: string; portal: boolean; opened: boolean }[];
}

/** "81%" for quizzes, "690" for mocks. */
export function averageText(r: Pick<MonthlyReport, "average" | "average_kind">): string {
  if (r.average === null) return "—";
  return r.average_kind === "scaled" ? String(r.average) : `${r.average}%`;
}

export function averageLabel(r: Pick<MonthlyReport, "average_kind">): string {
  return r.average_kind === "scaled" ? "متوسط الموك" : "متوسط الكويزات";
}

/** The month before this one (the last complete monthly report). */
export function previousMonth(now: number = Date.now()): string {
  return monthOptions(now)[1]?.value ?? cairoMonth(now);
}
