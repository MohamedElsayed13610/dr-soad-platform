// WhatsApp buttons (SPEC §11): nothing is ever sent automatically. Each button opens
// https://wa.me/<phone>?text=<message> with the chat and the message ready, and a person presses send.

/** Egypt: 01xxxxxxxxx → 201xxxxxxxxx; spaces, dashes, brackets and "+" removed. Null when it isn't a phone number. */
export function normalizeEgyptPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[\s\-()+.]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d{8,15}$/.test(digits)) return null;
  if (/^01\d{9}$/.test(digits)) return `2${digits}`;
  return digits;
}

/** The wa.me link, or null when the number can't be used. */
export function waLink(phone: string | null | undefined, text: string): string | null {
  const number = normalizeEgyptPhone(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
}

/** Student login details (add-student form, password reset). */
export function credentialsMessage({ name, code, password, link, brand }: { name: string; code: string; password: string | null; link: string; brand: string }): string {
  const first = name.trim().split(/\s+/)[0] ?? name;
  return [
    `أهلاً ${first} 👋`,
    `ده حسابك على منصة ${brand}:`,
    `كود الطالب: ${code}`,
    password ? `كلمة السر المؤقتة: ${password}` : null,
    `لينك المنصة: ${link}`,
    "أول ما تدخل هتغيّر كلمة السر.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** A short note to the student or the guardian, written by the assistant in WhatsApp. */
export function greetingMessage(name: string, brand: string): string {
  const first = name.trim().split(/\s+/)[0] ?? name;
  return `أهلاً، معاكم فريق ${brand} بخصوص ${first}.`;
}

// Western digits, like the rest of the app (lib/cairo-time.ts).
const AR = "ar-EG-u-nu-latn";
const AR_DAY = new Intl.DateTimeFormat(AR, { timeZone: "Africa/Cairo", weekday: "long", day: "numeric", month: "long" });
const AR_TIME = new Intl.DateTimeFormat(AR, { timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit" });
const CAIRO_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" });

/** "السبت 13 ديسمبر" (Intl puts a comma after the weekday; the design doesn't). */
function dayLabel(at: Date): string {
  return AR_DAY.format(at).replace("،", "").replace(/\s+/g, " ");
}

/** "النهارده، السبت 13 ديسمبر الساعة 5:00 م" or "يوم السبت 13 ديسمبر الساعة 5:00 م" (Cairo). */
export function sessionWhen(startsAt: string, now: Date = new Date()): string {
  const at = new Date(startsAt);
  const today = CAIRO_DATE.format(at) === CAIRO_DATE.format(now);
  return `${today ? "النهارده، " : "يوم "}${dayLabel(at)} الساعة ${AR_TIME.format(at)}`;
}

function guardianNote(lines: string[], brand: string): string {
  return ["السلام عليكم يا فندم،", ...lines, `فريق ${brand}`].join("\n");
}

/** Design Admin-Attendance: the guardian of a student who never joined. */
export function absentMessage({ name, startsAt, brand, now }: { name: string; startsAt: string; brand: string; now?: Date }): string {
  return guardianNote([`بنبلّغ حضرتك إن ${name} مدخلش حصة الماث ${sessionWhen(startsAt, now)}.`, "لو فيه عذر ياريت تبلّغنا."], brand);
}

/** Design Admin-Attendance: the guardian of a student who joined late. */
export function lateMessage({ name, startsAt, joinedAt, brand, now }: { name: string; startsAt: string; joinedAt: string | null; brand: string; now?: Date }): string {
  const when = sessionWhen(startsAt, now).split(" الساعة ")[0] ?? "";
  const time = joinedAt ? ` (${AR_TIME.format(new Date(joinedAt))})` : "";
  return guardianNote([`بنبلّغ حضرتك إن ${name} دخل حصة الماث ${when} متأخر${time}.`, "لو فيه عذر ياريت تبلّغنا."], brand);
}

/** "محتاجين متابعة": two absences in a row, or many lates this month. */
export function followUpMessage({ name, reason, count, brand }: { name: string; reason: "absent_streak" | "late_month"; count: number; brand: string }): string {
  const line = reason === "absent_streak"
    ? `بنبلّغ حضرتك إن ${name} غاب آخر ${count === 2 ? "حصتين" : `${count} حصص`} ورا بعض.`
    : `بنبلّغ حضرتك إن ${name} اتأخر ${count} مرات الشهر ده في حصص الماث.`;
  return guardianNote([line, "ياريت نتابع مع بعض عشان ميفوتهوش شرح."], brand);
}

/** "01001234567" for a stored "201001234567" (how a parent types it to log in). */
export function localPhone(normalized: string): string {
  return /^20\d{10}$/.test(normalized) ? `0${normalized.slice(2)}` : normalized;
}

/** SPEC §11 parent-portal invite: the link, the number to log in with and the code (or, for a
 * sibling on an existing account, that the child was added to it). */
export function portalInviteMessage({ child, phone, code, link, brand }: { child: string; phone: string; code: string | null; link: string; brand: string }): string {
  const lines = code
    ? [
        `ده حساب حضرتك على بوابة ولي الأمر، تتابع منه حضور ${child} ودرجاته والتقارير الشهرية:`,
        `اللينك: ${link}`,
        `رقم الدخول: ${localPhone(phone)}`,
        `الكود: ${code}`,
        "أول ما تدخل هتختار باسورد جديد.",
      ]
    : [`ضفنا ${child} لحساب حضرتك على بوابة ولي الأمر، ادخل بنفس الرقم والباسورد: ${link}`];
  return ["السلام عليكم يا فندم،", ...lines, `فريق ${brand}`].join("\n");
}

/** Reports · الاشتراكات: a renewal reminder to the guardian (SPEC §11, sent by hand). */
export function renewalReminder({ name, ends, ended, brand }: { name: string; ends: string; ended: boolean; brand: string }): string {
  const when = `اشتراك ${name} ${ended ? "خلص" : "بيخلص"} ${ends}.`.replace(/ \.$/, ".");
  return ["السلام عليكم يا فندم،", when, "لو حابب تجدد، ابعتلنا هنا وإحنا نظبطها.", `فريق ${brand}`].join("\n");
}

/** Reports · تقرير ولي الأمر: the month's summary to the guardian, with the portal link when the
 * portal is on (SPEC §11; opened by hand, never sent automatically). */
export function monthlyReportMessage(p: {
  child: string;
  month: string;
  attendance: string;
  averageLabel: string;
  average: string;
  summary: string;
  link: string | null;
  brand: string;
}): string {
  return [
    "السلام عليكم يا فندم،",
    `تقرير ${p.month} لـ ${p.child}:`,
    `الحضور: ${p.attendance}`,
    `${p.averageLabel}: ${p.average}`,
    p.summary,
    p.link ? `التقرير كامل في بوابة ولي الأمر: ${p.link}` : null,
    `فريق ${p.brand}`,
  ]
    .filter(Boolean)
    .join("\n");
}
