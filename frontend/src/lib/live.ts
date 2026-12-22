// Pure helpers for the student live page (design Student-Live, SPEC §10); unit-tested in unit/live.test.ts.
import type { AttendanceStatus, LiveSessionCard, LiveWeekItem } from "@/lib/types";

const AR = "ar-EG-u-nu-latn";
const TZ = "Africa/Cairo";
const DAY = new Intl.DateTimeFormat(AR, { timeZone: TZ, weekday: "long" });
const DATE = new Intl.DateTimeFormat(AR, { timeZone: TZ, day: "numeric", month: "long" });
const DAY_NUM = new Intl.DateTimeFormat("en-US", { timeZone: TZ, day: "numeric" });
const TIME = new Intl.DateTimeFormat(AR, { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const KEY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const DAY_MS = 86_400_000;

export const cairoKey = (d: Date | number | string) => KEY.format(new Date(d));
export const time = (iso: string | number) => TIME.format(new Date(iso));

export type Phase = "upcoming" | "open" | "live" | "ended";

/** upcoming → open (join opens N min before) → live (started) → ended. */
export function phaseOf(s: Pick<LiveSessionCard, "starts_at" | "ends_at" | "join_opens_at">, now: number): Phase {
  if (now > Date.parse(s.ends_at)) return "ended";
  if (now >= Date.parse(s.starts_at)) return "live";
  return now >= Date.parse(s.join_opens_at) ? "open" : "upcoming";
}

/** Design boxes: ساعة / دقيقة / ثانية, or يوم / ساعة / دقيقة when a day or more away. */
export function countdown(startsAt: string, now: number): { v: string; l: string }[] {
  const left = Math.max(0, Math.floor((Date.parse(startsAt) - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  const days = Math.floor(left / 86_400);
  const hours = Math.floor((left % 86_400) / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  if (days > 0) return [{ v: String(days), l: days === 1 ? "يوم" : days === 2 ? "يومين" : "أيام" }, { v: pad(hours), l: "ساعة" }, { v: pad(minutes), l: "دقيقة" }];
  return [{ v: pad(hours), l: "ساعة" }, { v: pad(minutes), l: "دقيقة" }, { v: pad(left % 60), l: "ثانية" }];
}

/** "النهارده 5:00 م" / "بكره 5:00 م" / "السبت 19 ديسمبر 5:00 م". */
export function whenLabel(iso: string, now: number): string {
  const key = cairoKey(iso);
  const day = key === cairoKey(now) ? "النهارده" : key === cairoKey(now + DAY_MS) ? "بكره" : `${DAY.format(new Date(iso))} ${DATE.format(new Date(iso))}`;
  return `${day} ${time(iso)}`;
}

/** "لايف دلوقتي · بدأت من 8 دقايق". */
export function liveChip(startsAt: string, now: number): string {
  const m = Math.max(0, Math.floor((now - Date.parse(startsAt)) / 60_000));
  if (m < 1) return "لايف دلوقتي · لسه بادئة";
  return `لايف دلوقتي · بدأت من ${m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : m <= 10 ? `${m} دقايق` : `${m} دقيقة`}`;
}

/** The time after which a join counts as late ("5:15"). */
export function lateAfter(startsAt: string, thresholdMinutes: number): string {
  return time(Date.parse(startsAt) + thresholdMinutes * 60_000);
}

export interface WeekDay {
  key: string;
  day: string;
  date: string;
  today: boolean;
  items: { kind: "session" | "exam"; text: string; today: boolean }[];
}

/** Seven days from today (design "الأسبوع ده"): sessions "Title · 5 م", exams by title. */
export function weekStrip(items: LiveWeekItem[], now: number): WeekDay[] {
  const todayKey = cairoKey(now);
  return Array.from({ length: 7 }, (_, i) => {
    const at = new Date(now + i * DAY_MS);
    const key = cairoKey(at);
    return {
      key,
      day: DAY.format(at),
      date: DAY_NUM.format(at),
      today: key === todayKey,
      items: items
        .filter((it) => cairoKey(it.starts_at) === key)
        .map((it) => ({ kind: it.kind, today: key === todayKey, text: it.kind === "session" ? `${it.title} · ${shortTime(it.starts_at)}` : it.title })),
    };
  });
}

/** "5 م", or "5:30 م" when not on the hour. */
export function shortTime(iso: string): string {
  return time(iso).replace(":00", "");
}

/** Past session pill (design M map); unmarked = before she joined the group. */
export const PAST_STATUS: Record<AttendanceStatus, { label: string; bg: string; fg: string }> = {
  present: { label: "حضرت", bg: "#E6F5EC", fg: "#17663C" },
  late: { label: "متأخر", bg: "#FFF5E0", fg: "#8A5A00" },
  absent: { label: "غبت", bg: "#FDEDEB", fg: "#9B2C22" },
  excused: { label: "بعذر", bg: "#EEF1FE", fg: "#3446A8" },
  unmarked: { label: "قبل ما تنضم", bg: "#F4EEF1", fg: "#6B3E58" },
};

export function pastLabel(status: AttendanceStatus, minutesLate: number | null): string {
  return status === "late" && minutesLate ? `متأخر ${minutesLate} د` : PAST_STATUS[status].label;
}

export function pastDate(iso: string): string {
  return `${DAY.format(new Date(iso))} ${DATE.format(new Date(iso))}`;
}

/** Donut arcs (design «حضوري»): one per non-zero status, in order, as fractions of the circle. */
export function donut(counts: { present: number; late: number; absent: number; excused: number }) {
  const parts = [
    { key: "present", label: "حاضر", n: counts.present, color: "#2FB572" },
    { key: "late", label: "متأخر", n: counts.late, color: "#E9A23B" },
    { key: "absent", label: "غايب", n: counts.absent, color: "#E5534B" },
    { key: "excused", label: "بعذر", n: counts.excused, color: "#6B7BD6" },
  ];
  const total = parts.reduce((sum, p) => sum + p.n, 0);
  let start = 0;
  const arcs = parts.filter((p) => p.n > 0).map((p) => {
    const arc = { ...p, start, size: p.n / total };
    start += arc.size;
    return arc;
  });
  const rate = total ? Math.round(((counts.present + counts.late) / total) * 100) : null;
  return { parts: parts.filter((p) => p.key !== "excused" || p.n > 0), arcs, total, rate };
}
