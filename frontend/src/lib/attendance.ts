// Pure helpers for the admin live roster (design Admin-Attendance, SPEC §10); unit-tested in unit/attendance.test.ts.
import type { AdminLiveSession, AttendanceStatus } from "@/lib/types";

const AR = "ar-EG-u-nu-latn";
const TZ = "Africa/Cairo";
const DAY = new Intl.DateTimeFormat(AR, { timeZone: TZ, weekday: "long" });
const DATE = new Intl.DateTimeFormat(AR, { timeZone: TZ, day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat(AR, { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const KEY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });

/** The design's status badges. Fixed colours in both themes, like every status colour (SPEC §2). */
export const STATUS_META: Record<AttendanceStatus, { label: string; soft: string; text: string; dot: string }> = {
  present: { label: "حاضر", soft: "#E6F5EC", text: "#17663C", dot: "#2FB572" },
  late: { label: "متأخر", soft: "#FFF5E0", text: "#8A5A00", dot: "#E9A23B" },
  absent: { label: "غايب", soft: "#FDEDEB", text: "#9B2C22", dot: "#E5534B" },
  excused: { label: "بعذر", soft: "#EEF1FE", text: "#3446A8", dot: "#6B7BD6" },
  unmarked: { label: "لسه مادخلش", soft: "#F4EEF1", text: "#6B3E58", dot: "#C9B6BF" },
};

export const PENCIL_CHOICES: Exclude<AttendanceStatus, "unmarked">[] = ["present", "late", "absent", "excused"];

export type Phase = "upcoming" | "live" | "ended";

export function phaseOf(s: Pick<AdminLiveSession, "starts_at" | "ends_at">, now: number = Date.now()): Phase {
  if (now < Date.parse(s.starts_at)) return "upcoming";
  return now > Date.parse(s.ends_at) ? "ended" : "live";
}

/** "النهارده · السبت" or "الثلاثاء 9 ديسمبر" (design session pills). */
export function pillLabel(startsAt: string, now: Date = new Date()): string {
  const at = new Date(startsAt);
  return KEY.format(at) === KEY.format(now) ? `النهارده · ${DAY.format(at)}` : `${DAY.format(at)} ${DATE.format(at)}`;
}

export function weekday(startsAt: string): string {
  return DAY.format(new Date(startsAt));
}

export function cairoTime(iso: string): string {
  return TIME.format(new Date(iso));
}

/** "بدأت 5:00 م · مدتها 90 دقيقة · 12 طالب في الجروب". */
export function sessionLine(s: Pick<AdminLiveSession, "starts_at" | "ends_at" | "audience_count" | "group_id">, now: number = Date.now()): string {
  const minutes = Math.round((Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 60_000);
  const phase = phaseOf(s, now);
  const start = phase === "upcoming" ? `بتبدأ ${pillLabel(s.starts_at, new Date(now))} ${cairoTime(s.starts_at)}` : `${phase === "live" ? "بدأت" : "كانت"} ${cairoTime(s.starts_at)}`;
  return `${start} · مدتها ${minutes} دقيقة · ${s.audience_count} طالب ${s.group_id ? "في الجروب" : "في المرحلة"}`;
}

/** Minutes after the start (a late join); null before the start or without a join. */
export function minutesLate(joinedAt: string | null, startsAt: string): number | null {
  if (!joinedAt) return null;
  const late = Math.floor((Date.parse(joinedAt) - Date.parse(startsAt)) / 60_000);
  return late > 0 ? late : null;
}

/** Which session the screen opens on: the running one, else the latest that started, else the next one. */
export function defaultSession<T extends Pick<AdminLiveSession, "id" | "starts_at" | "ends_at">>(sessions: T[], now: number = Date.now()): T | undefined {
  const live = sessions.find((s) => phaseOf(s, now) === "live");
  if (live) return live;
  const started = sessions.filter((s) => Date.parse(s.starts_at) <= now).sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  if (started[0]) return started[0];
  return [...sessions].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
}

/** Three pills around now: the next upcoming (if any) and the latest ones that started, newest first; the selected one always shows. */
export function pillSessions<T extends Pick<AdminLiveSession, "id" | "starts_at" | "ends_at">>(sessions: T[], selectedId: number | null, now: number = Date.now()): T[] {
  const started = sessions.filter((s) => Date.parse(s.starts_at) <= now).sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const next = sessions.filter((s) => Date.parse(s.starts_at) > now).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
  const picked = [...(next ? [next] : []), ...started].slice(0, 3);
  const selected = sessions.find((s) => s.id === selectedId);
  if (selected && !picked.some((s) => s.id === selected.id)) picked.splice(picked.length - 1, 1, selected);
  return picked.sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
}
