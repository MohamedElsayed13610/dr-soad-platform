// SPEC §11: wa.me links only, Egyptian numbers normalised.
import { test } from "node:test";
import assert from "node:assert/strict";
import { credentialsMessage, normalizeEgyptPhone, waLink, absentMessage, followUpMessage, lateMessage, sessionWhen, localPhone, portalInviteMessage, renewalReminder, monthlyReportMessage, reopenedMessage } from "../src/lib/whatsapp.ts";

test("Egyptian numbers become 20…; other formats are cleaned", () => {
  assert.equal(normalizeEgyptPhone("010 2345 6789"), "201023456789");
  assert.equal(normalizeEgyptPhone("+20 12 8765 4321"), "201287654321");
  assert.equal(normalizeEgyptPhone("0020-128-765-4321"), "201287654321");
  assert.equal(normalizeEgyptPhone("201023456789"), "201023456789");
  assert.equal(normalizeEgyptPhone("+974 5555 1234"), "97455551234");
  assert.equal(normalizeEgyptPhone(""), null);
  assert.equal(normalizeEgyptPhone("مفيش"), null);
  assert.equal(normalizeEgyptPhone("123"), null);
  // Phase R4: the same rule as the backend's parent login (Arabic digits, the 0 left out, marks).
  assert.equal(normalizeEgyptPhone("٠١٠٠١٢٣٤٥٦٧"), "201001234567");
  assert.equal(normalizeEgyptPhone("۰۱۰۰۱۲۳۴۵۶۷"), "201001234567");
  assert.equal(normalizeEgyptPhone("+٢٠ ١٠٠ ١٢٣ ٤٥٦٧"), "201001234567");
  assert.equal(normalizeEgyptPhone("1001234567"), "201001234567");
  assert.equal(normalizeEgyptPhone("\u200e0100 123 4567\u200f"), "201001234567");
});

test("wa.me link carries the encoded message, or null without a usable number", () => {
  assert.equal(waLink("01023456789", "أهلاً & سلام"), `https://wa.me/201023456789?text=${encodeURIComponent("أهلاً & سلام")}`);
  assert.equal(waLink("", "x"), null);
});

test("credentials message has the code, the password and the link", () => {
  const text = credentialsMessage({ name: "يوسف خالد", code: "DS-000123", password: "pk7-92m", link: "https://example.test/login", brand: "Brand" });
  assert.match(text, /^أهلاً يوسف/);
  for (const part of ["DS-000123", "pk7-92m", "https://example.test/login", "Brand"]) assert.ok(text.includes(part), part);
  assert.ok(!credentialsMessage({ name: "x", code: "DS-1", password: null, link: "l", brand: "b" }).includes("كلمة السر المؤقتة"));
});

test("attendance messages for the guardian", () => {
  const now = new Date("2026-12-12T16:00:00Z"); // Saturday 12 Dec, 18:00 Cairo
  const startsAt = "2026-12-12T15:00:00Z"; // 17:00 Cairo
  assert.match(sessionWhen(startsAt, now), /^النهارده، السبت 12 ديسمبر الساعة 5:00 م$/);
  assert.match(sessionWhen("2026-12-09T15:00:00Z", now), /^يوم الأربعاء 9 ديسمبر الساعة/);
  const absent = absentMessage({ name: "كريم محمود", startsAt, brand: "Dr. Soad Hassan", now });
  assert.equal(absent.split("\n")[0], "السلام عليكم يا فندم،");
  assert.match(absent, /إن كريم محمود مدخلش حصة الماث النهارده، السبت/);
  assert.equal(absent.split("\n").at(-1), "فريق Dr. Soad Hassan");
  const late = lateMessage({ name: "نور أحمد", startsAt, joinedAt: "2026-12-12T15:22:00Z", brand: "B", now });
  assert.match(late, /إن نور أحمد دخل حصة الماث النهارده، السبت 12 ديسمبر متأخر \(5:22 م\)\./);
  assert.match(followUpMessage({ name: "زياد", reason: "absent_streak", count: 2, brand: "B" }), /غاب آخر حصتين ورا بعض/);
  assert.match(followUpMessage({ name: "نور", reason: "late_month", count: 4, brand: "B" }), /اتأخر 4 مرات الشهر ده/);
});

test("parent portal invite", () => {
  assert.equal(localPhone("201001234567"), "01001234567");
  assert.equal(localPhone("97455551234"), "97455551234");
  const invite = portalInviteMessage({ child: "يوسف", code: "DS-000005", link: "https://x/parent/login", brand: "B" });
  assert.match(invite, /اللينك: https:\/\/x\/parent\/login\nكود يوسف: DS-000005\n/);
  assert.match(invite, /من غير باسورد/);
  assert.doesNotMatch(invite, /الكود: |باسورد جديد/);
  assert.equal(invite.split("\n").at(-1), "فريق B");
});

test("renewal reminder", () => {
  const soon = renewalReminder({ name: "أحمد", ends: "يوم 25 نوفمبر", ended: false, brand: "B" });
  assert.match(soon, /اشتراك أحمد بيخلص يوم 25 نوفمبر\./);
  assert.match(renewalReminder({ name: "أحمد", ends: "يوم 5 نوفمبر", ended: true, brand: "B" }), /اشتراك أحمد خلص يوم 5 نوفمبر\./);
  assert.equal(soon.split("\n").at(-1), "فريق B");
});

test("monthly report message", () => {
  const base = { child: "يوسف خالد", month: "نوفمبر 2026", attendance: "7 / 8", averageLabel: "متوسط الكويزات", average: "81%", summary: "غياب حصة 22 نوفمبر.", brand: "B" };
  const withLink = monthlyReportMessage({ ...base, link: "https://x/parent/reports" });
  assert.match(withLink, /تقرير نوفمبر 2026 لـ يوسف خالد:\nالحضور: 7 \/ 8\nمتوسط الكويزات: 81%\nغياب حصة 22 نوفمبر\.\nالتقرير كامل في بوابة ولي الأمر: https:\/\/x\/parent\/reports\nفريق B/);
  assert.doesNotMatch(monthlyReportMessage({ ...base, link: null }), /بوابة/);
});

test("the message after opening an exam again", () => {
  assert.equal(
    reopenedMessage("يحيى سامح", "Quiz 3", "Dr. Soad"),
    "أهلاً يا يحيى، فتحتلك امتحان «Quiz 3» تاني على Dr. Soad. ادخل حلّه من صفحة الامتحانات، والوقت بيبدأ من أول ما تدوس ابدأ.",
  );
  assert.match(reopenedMessage("Omar", "Q", ""), /على المنصة\./);
});
