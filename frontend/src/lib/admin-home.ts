// The admin home (PHASE-R R6 `admin` row): today's sessions, exams open now, the group boxes,
// «محتاجين منك دلوقتي», the latest results. Pure, unit-tested in unit/admin-home.test.ts.
import type { GroupBoxProps } from "@/components/objects/group-box";
import { cairoDayDateTime, cairoHour } from "@/lib/cairo-time";
import { stageLabel } from "@/lib/courses";
import { studentCount } from "@/lib/groups";
import { cairoKey, time } from "@/lib/live";
import { groupPair } from "@/lib/object-palette";
import { percentLabel } from "@/lib/objects";
import type { AdminOpenExam, AdminTodaySession, GroupCard } from "@/lib/types";

/** «صباح الخير» before noon in Cairo, «مساء الخير» after. */
export function greeting(now: Date): string {
  return cairoHour(now) < 12 ? "صباح الخير" : "مساء الخير";
}

const sessions = (n: number) => (n === 1 ? "حصة" : n === 2 ? "حصتين" : `${n} حصص`);
const exams = (n: number) => (n === 1 ? "امتحان مفتوح" : n === 2 ? "امتحانين مفتوحين" : `${n} امتحانات مفتوحة`);

/** The page title: what today holds, e.g. «النهارده عندك حصتين وامتحان مفتوح». */
export function homeTitle(todayCount: number, openCount: number): string {
  const parts = [todayCount ? sessions(todayCount) : "", openCount ? exams(openCount) : ""].filter(Boolean);
  return parts.length ? `النهارده عندك ${parts.join(" و")}` : "النهارده مفيش حصص ولا امتحانات مفتوحة";
}

export type TodayState = { word: string; tone: "live" | "later" | "close" | "done"; href: string };

/** A session of today: on now, later today, ended with its attendance still open, or done. */
export function todayState(s: AdminTodaySession, now: number): TodayState {
  const start = Date.parse(s.starts_at);
  const end = Date.parse(s.ends_at);
  if (now < start) return { word: `الساعة ${time(s.starts_at)}`, tone: "later", href: "/admin/live" };
  if (now <= end) return { word: "شغالة دلوقتي", tone: "live", href: `/admin/attendance/${s.id}` };
  if (!s.finalized) return { word: "اقفلي الحضور", tone: "close", href: `/admin/attendance/${s.id}` };
  return { word: "خلصت", tone: "done", href: `/admin/attendance/${s.id}` };
}

/** When an open exam closes: «بيقفل النهارده 9:00 م», «بيقفل الخميس 24 ديسمبر، 9:00 م», or «مفتوح على طول». */
export function examDeadline(e: Pick<AdminOpenExam, "ends_at">, now: number): string {
  if (!e.ends_at) return "مفتوح على طول";
  return cairoKey(e.ends_at) === cairoKey(now) ? `بيقفل النهارده ${time(e.ends_at)}` : `بيقفل ${cairoDayDateTime(e.ends_at)}`;
}

/** «سلّموا 2 من 3» (or just «سلّموا 2» when no group can see it yet). */
export function solvedText(e: Pick<AdminOpenExam, "solved" | "eligible">): string {
  return e.eligible ? `سلّموا ${e.solved} من ${e.eligible}` : `سلّموا ${e.solved}`;
}

/** A group card as a file box (design v2 Main `groups`). */
export function groupBox(card: GroupCard): Omit<GroupBoxProps, "href" | "onClick" | "index" | "morph" | "current"> {
  const advanced = card.stage === "advanced";
  return {
    name: card.name,
    stage: card.track && card.stage ? stageLabel(card.track, card.stage) : null,
    when: card.schedule_text,
    pair: groupPair(card.color_key),
    members: card.members_count,
    progressText: advanced
      ? `حلّوا ${card.progress_done} من ${card.progress_total} امتحانات`
      : `خلصوا ${card.progress_done} من ${card.progress_total} دروس`,
    progress: card.progress_percent,
    counts: [studentCount(card.members_count), `حضور ${percentLabel(card.attendance_percent)}`, `متوسط ${percentLabel(card.average_percent)}`],
  };
}
