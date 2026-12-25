// «ملف الجروب» (PHASE-R R6, design v2 Main `group`): the words and numbers of its blocks.
// Pure, unit-tested in unit/group-file.test.ts.
import { isStrong } from "@/lib/thresholds";
import type { GroupFile, GroupFileMember } from "@/lib/types";

const pc = (v: number | null | undefined) => (v == null ? "–" : `${v}%`);
const first = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Why a student needs her now, in the design's order; "" when nothing does. A student with no exam
 *  yet isn't counted here; untested() lists them apart (foundation rule 1.3.12). */
export function whyNeeded(m: GroupFileMember): string {
  if (m.average != null && m.average < 50) return `المتوسط ${m.average}%`;
  if (m.attendance != null && m.attendance < 80) return `الحضور ${m.attendance}%`;
  if (m.last_change != null && m.last_change < 0) return `آخر امتحان نزل ${-m.last_change}`;
  return "";
}

export function tested(file: GroupFile): GroupFileMember[] {
  return file.members.filter((m) => m.average != null);
}

export function untested(file: GroupFile): GroupFileMember[] {
  return file.members.filter((m) => m.average == null);
}

/** «محتاجين منك دلوقتي»: every student who needs her, the same students the KPI counts. */
export function needing(file: GroupFile): { m: GroupFileMember; why: string }[] {
  return file.members.map((m) => ({ m, why: whyNeeded(m) })).filter((x) => x.why);
}

export function groupAverage(file: GroupFile): number | null {
  // Foundation rule 1.3.11: the card's number (the server's one definition), the same on every page.
  if (file.group && file.group.average_percent !== undefined) {
    return file.group.average_percent == null ? null : Math.round(file.group.average_percent);
  }
  const t = tested(file);
  return t.length ? Math.round(t.reduce((s, m) => s + (m.average ?? 0), 0) / t.length) : null;
}

/** The handwritten line in the hero. */
export function groupNote(file: GroupFile): string {
  const t = tested(file);
  if (!t.length) return file.members.length ? "لسه مفيش نتايج. أول كويز هيوريكي مستواهم." : "الجروب مستني أول طالب.";
  const best = [...t].sort((a, b) => (b.average ?? 0) - (a.average ?? 0))[0]!;
  const weak = [...file.lessons].sort((a, b) => a.average - b.average)[0];
  // Foundation rule 1.3.5: nobody is praised under 50% («في الصدارة بـ 0%»).
  const lead = isStrong(best.average) ? `${first(best.full_name)} في الصدارة بـ ${best.average}%.` : "لسه محدش وصل لـ 50%.";
  return weak && weak.average < 80 ? `${lead} الجروب كله محتاج حصة مراجعة على ${weak.title}.` : lead;
}

/** «آخر حصة», «آخر حصتين», «آخر 5 حصص», «آخر 12 حصة». */
export function lastSessions(n: number): string {
  if (n === 1) return "آخر حصة";
  if (n === 2) return "آخر حصتين";
  return n >= 3 && n <= 10 ? `آخر ${n} حصص` : `آخر ${n} حصة`;
}

export type GroupKpi = { name: string; value: string; note: string; tone: "muted" | "good" | "bad" };

export function groupKpis(file: GroupFile): GroupKpi[] {
  const n = file.members.length;
  const t = tested(file);
  const means = file.exams.map((e) => e.mean);
  const change = means.length > 1 ? means[means.length - 1]! - means[means.length - 2]! : null;
  const top = [...t].sort((a, b) => (b.average ?? 0) - (a.average ?? 0))[0];
  const best = top && isStrong(top.average) ? top : undefined; // foundation rule 1.3.5
  const marked = file.sessions.reduce((s, x) => s + x.marked, 0);
  const attended = file.sessions.reduce((s, x) => s + x.attended, 0);
  return [
    { name: "امتحنوا", value: String(t.length), note: `من ${n}`, tone: "muted" },
    {
      name: "آخر امتحان",
      value: pc(means.length ? means[means.length - 1] : null),
      note: !means.length ? "لسه" : change == null ? "أول امتحان" : change < 0 ? `نزل ${-change}` : change > 0 ? `طلع ${change}` : "ثابت",
      tone: change == null || change === 0 ? "muted" : change < 0 ? "bad" : "good",
    },
    { name: "أعلى متوسط", value: pc(best?.average), note: best ? best.full_name : t.length ? "محدش فوق 50%" : "لسه", tone: "muted" },
    { name: "الحضور", value: marked ? `${Math.round((attended / marked) * 100)}%` : "–", note: file.sessions.length ? lastSessions(file.sessions.length) : "لسه مفيش حصص", tone: "muted" },
    { name: "فوق 80%", value: String(t.filter((m) => (m.average ?? 0) >= 80).length), note: `من ${n}`, tone: "muted" },
    {
      name: "محتاجين متابعة",
      value: String(needing(file).length),
      note: untested(file).length ? `من ${n} · ${untested(file).length} من غير امتحانات` : `من ${n}`,
      tone: "muted",
    },
  ];
}

/** «طلع مركز», «نزل 2 مركز», «ثابت», «جديد». */
export function moveText(trend: number | null): string {
  if (trend == null) return "جديد";
  if (trend === 0) return "ثابت";
  const n = Math.abs(trend);
  const places = n === 1 ? "مركز" : n === 2 ? "مركزين" : `${n} مراكز`;
  return trend > 0 ? `طلع ${places}` : `نزل ${places}`;
}

/** The weakest lesson line under the matrix. */
export function weakLine(file: GroupFile): string {
  const weak = [...file.lessons].sort((a, b) => a.average - b.average)[0];
  return weak ? `أضعف درس عند الجروب: ${weak.title} بمتوسط ${weak.average}%` : "";
}

/** The trend chart's points: the group's mean per exam, the top score as the dashed line. */
export function groupTrend(file: GroupFile) {
  return file.exams.map((e, i) => ({ exam_id: e.exam_id, attempt_id: e.exam_id, title: e.title, value: e.mean, submitted_at: String(i), group_avg: e.top }));
}
