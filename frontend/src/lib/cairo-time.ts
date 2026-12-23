// Exam scheduling is authored in Cairo local time and stored/sent as UTC (backend boundary rule
// for Phase 5 — ARCHITECTURE.md A1: "everything is stored in UTC; Cairo time is only for
// display"). Uses Intl's built-in IANA tz database instead of a hardcoded +02:00 offset, so this
// stays correct even if Egypt's DST policy changes again.
const CAIRO_TZ = "Africa/Cairo";

function cairoOffsetMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CAIRO_TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asIfUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return (asIfUtc - date.getTime()) / 60000;
}

/** UTC ISO string -> "YYYY-MM-DDTHH:mm" for a <input type="datetime-local"> showing Cairo time. */
export function toCairoInputValue(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CAIRO_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** "YYYY-MM-DDTHH:mm" (interpreted as Cairo local time) -> UTC ISO string for the API. */
export function fromCairoInputValue(value: string): string {
  const [datePart = "", timePart = "00:00"] = value.split("T");
  const [y = 1970, m = 1, d = 1] = datePart.split("-").map(Number);
  const [hh = 0, mm = 0] = timePart.split(":").map(Number);
  const guessUtcMs = Date.UTC(y, m - 1, d, hh, mm);
  const offsetMinutes = cairoOffsetMinutes(new Date(guessUtcMs));
  return new Date(guessUtcMs - offsetMinutes * 60000).toISOString();
}

// Arabic words, Western digits (DESIGN.md §5): plain "ar-EG" would print Arabic-Indic digits.
const AR = "ar-EG-u-nu-latn";

/** For read-only display, e.g. the exam list's starts_at/ends_at columns. */
export function formatCairo(iso?: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

/** Hour of the day in Cairo (0–23). */
export function cairoHour(date: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: CAIRO_TZ, hour: "2-digit", hour12: false }).format(date)) % 24;
}

/** { day: "18", month: "ديسمبر" } for a date tile (design Student-Home). */
export function cairoDayMonth(iso: string): { day: string; month: string } {
  const date = new Date(iso);
  return {
    day: new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, day: "numeric" }).format(date),
    month: new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, month: "long" }).format(date),
  };
}

/** "السبت · 5:00 م" (design Student-Home). */
export function cairoWeekdayTime(iso: string): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, weekday: "long" }).format(date);
  const time = new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, hour: "numeric", minute: "2-digit" }).format(date);
  return `${day} · ${time}`;
}

/** "5:07 م" — time only, Cairo. */
export function formatCairoTime(iso?: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

/** "الخميس 24 ديسمبر، 9:00 م" (design v2 Exams: a paper's deadline or opening). */
export function cairoDayDateTime(iso: string): string {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, weekday: "long", day: "numeric", month: "long" }).format(date).replace("،", "");
  const time = new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, hour: "numeric", minute: "2-digit" }).format(date);
  return `${day}، ${time}`;
}

/** "16 ديسمبر" (design v2 Exams: the day a paper was handed in). */
export function cairoDate(iso: string): string {
  return new Intl.DateTimeFormat(AR, { timeZone: CAIRO_TZ, day: "numeric", month: "long" }).format(new Date(iso));
}
