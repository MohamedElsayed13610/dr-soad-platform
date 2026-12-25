// Parent portal (design Parent-Portal, SPEC §12): the overview's types and the text it shows.
// Pure (only the pure palette module), so the unit tests can load it directly.

import { groupPair, pairBackground, type ObjectPair } from "@/lib/object-palette";

export interface ParentKid {
  id: number;
  full_name: string;
  student_code: string;
}

export interface ParentExamRow {
  title: string;
  kind: "basic" | "mock";
  submitted_at: string | null;
  score_points: number;
  total_points: number;
  percentage: number;
  scaled: number | null;
}

export interface ParentSessionRow {
  title: string;
  starts_at: string;
  status: "present" | "late" | "absent" | "excused";
}

export interface ParentOverview {
  children: ParentKid[];
  child: ParentKid;
  grade_level: string | null;
  course_title: string | null;
  track: "est" | "sat" | null;
  stage: "basics" | "advanced" | null;
  group_name: string | null;
  /** The group's object colour pair (lib/object-palette.ts); null without a group. */
  group_color_key: number | null;
  schedule_text: string;
  basics_average: number | null;
  lessons_done: number | null;
  /** Every Basics lesson watched (foundation rule 1.3.6). */
  basics_complete: boolean;
  lessons_total: number | null;
  month_attended: number;
  month_total: number;
  month_absent: number;
  last_absence: { title: string; starts_at: string; has_recording: boolean } | null;
  average: { kind: "scaled" | "percent"; value: number; count: number; max: number | null } | null;
  rank: number | null;
  rank_of: number | null;
  strong: string[];
  weak: string[];
  exams: ParentExamRow[];
  sessions: ParentSessionRow[];
  notes: { body: string; created_at: string }[];
  subscription_status: "active" | "expired" | "suspended";
  subscription_expires_at: string | null;
}

const AR = "ar-EG-u-nu-latn";
const TZ = "Africa/Cairo";
const DAY_MONTH = new Intl.DateTimeFormat(AR, { timeZone: TZ, day: "numeric", month: "long" });
const DAY_MONTH_YEAR = new Intl.DateTimeFormat(AR, { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
const WEEKDAY = new Intl.DateTimeFormat(AR, { timeZone: TZ, weekday: "long" });
const CAIRO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

export const GRADE_LABEL: Record<string, string> = { g10: "Grade 10", g11: "Grade 11", g12: "Grade 12" };

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** "EST I · Grade 11" (the course and the school year). */
export function trackLine(o: Pick<ParentOverview, "course_title" | "grade_level" | "track">): string {
  const course = o.course_title ?? (o.track ? o.track.toUpperCase() : null);
  return [course, o.grade_level ? GRADE_LABEL[o.grade_level] : null].filter(Boolean).join(" · ");
}

/** Under the stage journey. Written without he/she: the platform doesn't store it. */
export function stageNote(o: Pick<ParentOverview, "stage" | "basics_average" | "lessons_done" | "lessons_total">): string {
  if (o.stage === "advanced") {
    const done = o.basics_average !== null ? `البيزكس خلص بـ ${o.basics_average}% · ` : "";
    return `${done}دلوقتي في الأدفانسد: موكات من امتحانات حقيقية`;
  }
  if (o.stage === "basics") {
    return o.lessons_total ? `في البيزكس · ${o.lessons_done ?? 0} من ${o.lessons_total} درس خلصوا` : "في البيزكس";
  }
  return "لسه مش في جروب";
}

/** "غياب حصة السبت 22 نوفمبر". */
export function absenceTitle(iso: string): string {
  const d = new Date(iso);
  return `غياب حصة ${WEEKDAY.format(d)} ${DAY_MONTH.format(d)}`;
}

export function dayLabel(iso: string | null, now: number = Date.now()): string {
  if (!iso) return "";
  const day = CAIRO_DATE.format(new Date(iso));
  if (day === CAIRO_DATE.format(new Date(now))) return "النهارده";
  if (day === CAIRO_DATE.format(new Date(now - 86_400_000))) return "أمس";
  return DAY_MONTH.format(new Date(iso));
}

/** Mocks as the scaled score (SPEC §6.2), quizzes as points. */
export function examScore(e: ParentExamRow): string {
  return e.scaled !== null ? String(e.scaled) : `${e.score_points} / ${e.total_points}`;
}

export function averageCard(o: Pick<ParentOverview, "average" | "stage">): { label: string; value: string; note: string } {
  const label = o.stage === "advanced" ? "متوسط الموك" : "متوسط الكويزات";
  const a = o.average;
  if (!a) return { label, value: "—", note: o.stage === "advanced" ? "لسه ما حلّش موك" : "لسه مفيش كويزات" };
  if (a.kind === "scaled") return { label, value: String(a.value), note: `من ${a.max ?? 800}` };
  return { label, value: `${a.value}%`, note: a.count === 1 ? "من كويز واحد" : `من ${a.count} كويزات` };
}

export function subscriptionLine(status: ParentOverview["subscription_status"], expires: string | null): { text: string; ok: boolean } {
  if (status === "active") return { text: expires ? `نشط لحد ${DAY_MONTH_YEAR.format(new Date(expires))}` : "نشط", ok: true };
  if (status === "expired") return { text: expires ? `خلص يوم ${DAY_MONTH_YEAR.format(new Date(expires))}` : "خلص", ok: false };
  return { text: "موقوف", ok: false };
}

export const SESSION_STATUS: Record<ParentSessionRow["status"], string> = {
  present: "حضر",
  late: "اتأخر",
  absent: "غاب",
  excused: "بعذر",
};

/** The academy's WhatsApp link (settings) with a ready message, for wa.me / api.whatsapp.com links;
 * any other http(s) link is used as it is. */
export function whatsappWithText(url: string | null | undefined, text: string): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (/(^|\.)wa\.me$|(^|\.)whatsapp\.com$/.test(parsed.hostname)) parsed.searchParams.set("text", text);
  return parsed.href;
}

export function renewMessage(kid: ParentKid): string {
  return `السلام عليكم، عايز أجدد اشتراك ${kid.full_name}${kid.student_code ? ` (${kid.student_code})` : ""}.`;
}

// ------------------------------------------------------------------ design v2 Parent (R4) ----

/** "حصة" / "حصتين" / "حصص": the counted noun after a number (design: "9 من 12 حصة", "8 من 8 حصص"). */
export function sessionsWord(n: number): string {
  return n >= 3 && n <= 10 ? "حصص" : "حصة";
}

/** The red card: «غاب 3 حصص الشهر ده» / «آخر غياب: الثلاثاء 15 ديسمبر». Null when there's nothing
 * to say (no absence this month and none in the last two weeks). */
export function absenceAlert(o: Pick<ParentOverview, "month_absent" | "last_absence">): { title: string; body: string } | null {
  const last = o.last_absence;
  if (!o.month_absent && !last) return null;
  const n = o.month_absent;
  const lastDay = last ? `${WEEKDAY.format(new Date(last.starts_at))} ${DAY_MONTH.format(new Date(last.starts_at))}` : "";
  if (!n && last) {
    return { title: absenceTitle(last.starts_at), body: last.has_recording ? "تسجيل الحصة موجود في الدروس." : "" };
  }
  const count = n === 1 ? "حصة" : n === 2 ? "حصتين" : `${n} ${sessionsWord(n)}`;
  return { title: `غاب ${count} الشهر ده`, body: last ? `آخر غياب: ${lastDay}` : "" };
}

export type AverageLevel = "mastered" | "needs_work" | "needs_improvement";

/** Under the average (design: "متفوقة", "محتاج متابعة"; written for any child). */
export const AVERAGE_NOTE: Record<AverageLevel, string> = {
  mastered: "متفوق",
  needs_work: "كويس",
  needs_improvement: "محتاج متابعة",
};

/** The design's score pills (≥ the "mastered" mark green, the middle yellow, below red), dark text. */
export const EXAM_FILL: Record<AverageLevel, string> = {
  mastered: "#7BE3B0",
  needs_work: "#FFC861",
  needs_improvement: "#FF9384",
};

/** The three numbers: حضور الشهر, المتوسط, الترتيب. `level` grades a percentage average
 * (lib/thresholds, passed in to keep this file free of runtime imports). */
export function parentStats(
  o: Pick<ParentOverview, "month_attended" | "month_total" | "average" | "rank" | "rank_of">,
  level: (pct: number) => AverageLevel,
): { n: string; v: string; d: string }[] {
  const attendance = o.month_total
    ? { v: `${Math.round((100 * o.month_attended) / o.month_total)}%`, d: `${o.month_attended} من ${o.month_total} ${sessionsWord(o.month_total)}` }
    : { v: "—", d: "لسه مفيش حصص" };
  const a = o.average;
  const average = !a
    ? { v: "—", d: "لسه ما امتحنش" }
    : a.kind === "scaled"
      ? { v: String(a.value), d: `من ${a.max ?? 800}` }
      : { v: `${a.value}%`, d: AVERAGE_NOTE[level(a.value)] };
  return [
    { n: "حضور الشهر", ...attendance },
    { n: "المتوسط", ...average },
    { n: "الترتيب", v: o.rank !== null ? String(o.rank) : "—", d: o.rank_of ? `من ${o.rank_of} بالنقط` : "في الجروب" },
  ];
}

type FolderInput = Pick<ParentOverview, "group_color_key" | "track">;

/** The child's folder pair: their group's colour (PHASE-R R5.2); without a group, the track's as in
 *  design v2 Parent (EST green, SAT teal). */
export function folderPair(o: FolderInput): ObjectPair {
  if (o.group_color_key !== null && o.group_color_key !== undefined) return groupPair(o.group_color_key);
  return groupPair(o.track === "sat" ? 3 : 0);
}

export function folderBackground(o: FolderInput): string {
  return pairBackground(folderPair(o));
}

/** البيزكس → الأدفانسد → الامتحان: which bars are full. The Basics bar fills once she is in it, and
 *  stays full after only if every Basics lesson was watched (foundation rule 1.3.6). */
export function stageSteps(stage: ParentOverview["stage"], basicsComplete = false): { n: string; on: boolean }[] {
  const on = [stage === "basics" || (stage === "advanced" && basicsComplete), stage === "advanced", false];
  return ["البيزكس", "الأدفانسد", "الامتحان"].map((n, i) => ({ n, on: on[i]! }));
}

/** «كلّم د. سعاد على واتساب» on the login page, for a parent who doesn't have the code. */
export const LOGIN_HELP_MESSAGE = "السلام عليكم، محتاج كود ابني أو بنتي عشان أدخل بوابة ولي الأمر.";
