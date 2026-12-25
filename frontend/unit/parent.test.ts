import assert from "node:assert/strict";
import { test } from "node:test";
import {
  absenceAlert,
  absenceTitle,
  averageCard,
  dayLabel,
  examScore,
  folderBackground,
  parentStats,
  renewMessage,
  sessionsWord,
  stageNote,
  stageSteps,
  subscriptionLine,
  trackLine,
  whatsappWithText,
  type AverageLevel,
} from "../src/lib/parent.ts";
import { NO_REFRESH_PATHS, sessionScope } from "../src/lib/session-scope.ts";

const now = Date.parse("2026-12-22T10:00:00Z"); // Tuesday 22 Dec, 12:00 Cairo

test("stage note and track line", () => {
  assert.equal(stageNote({ stage: "advanced", basics_average: 81, lessons_done: null, lessons_total: null }), "البيزكس خلص بـ 81% · دلوقتي في الأدفانسد: موكات من امتحانات حقيقية");
  assert.equal(stageNote({ stage: "basics", basics_average: null, lessons_done: 5, lessons_total: 16 }), "في البيزكس · 5 من 16 درس خلصوا");
  assert.equal(stageNote({ stage: null, basics_average: null, lessons_done: null, lessons_total: null }), "لسه مش في جروب");
  assert.equal(trackLine({ course_title: "EST I", grade_level: "g11", track: "est" }), "EST I · Grade 11");
  assert.equal(trackLine({ course_title: null, grade_level: null, track: "sat" }), "SAT");
});

test("dates, absence and scores", () => {
  assert.equal(absenceTitle("2026-11-21T15:00:00Z"), "غياب حصة السبت 21 نوفمبر");
  assert.equal(dayLabel("2026-12-22T06:00:00Z", now), "النهارده");
  assert.equal(dayLabel("2026-12-21T20:00:00Z", now), "أمس");
  assert.equal(dayLabel("2026-11-30T12:00:00Z", now), "30 نوفمبر");
  const base = { title: "x", kind: "basic" as const, submitted_at: null, score_points: 17, total_points: 20, percentage: 85, scaled: null };
  assert.equal(examScore(base), "17 / 20");
  assert.equal(examScore({ ...base, kind: "mock", scaled: 760 }), "760");
});

test("average card", () => {
  assert.deepEqual(averageCard({ stage: "advanced", average: { kind: "scaled", value: 690, count: 3, max: 800 } }), { label: "متوسط الموك", value: "690", note: "من 800" });
  assert.deepEqual(averageCard({ stage: "basics", average: { kind: "percent", value: 84, count: 6, max: null } }), { label: "متوسط الكويزات", value: "84%", note: "من 6 كويزات" });
  assert.equal(averageCard({ stage: "basics", average: null }).value, "—");
});

test("subscription and renewal link", () => {
  assert.deepEqual(subscriptionLine("active", "2027-01-31T21:59:59Z"), { text: "نشط لحد 31 يناير 2027", ok: true });
  assert.equal(subscriptionLine("expired", null).ok, false);
  const msg = renewMessage({ id: 1, full_name: "يوسف خالد", student_code: "DS-000005" });
  assert.equal(msg, "السلام عليكم، عايز أجدد اشتراك يوسف خالد (DS-000005).");
  const href = whatsappWithText("https://wa.me/201000000000", msg);
  assert.equal(new URL(href ?? "").searchParams.get("text"), msg);
  assert.equal(whatsappWithText("https://example.com/contact", msg), "https://example.com/contact");
  assert.equal(whatsappWithText("javascript:alert(1)", msg), null);
  assert.equal(whatsappWithText("", msg), null);
});

// Design v2 Parent (Phase R4).
const level = (pct: number): AverageLevel => (pct >= 80 ? "mastered" : pct >= 50 ? "needs_work" : "needs_improvement");

test("absence card", () => {
  const last = { title: "Functions", starts_at: "2026-12-15T15:00:00Z", has_recording: false };
  assert.equal(absenceAlert({ month_absent: 0, last_absence: null }), null);
  assert.deepEqual(absenceAlert({ month_absent: 3, last_absence: last }), { title: "غاب 3 حصص الشهر ده", body: "آخر غياب: الثلاثاء 15 ديسمبر" });
  assert.equal(absenceAlert({ month_absent: 1, last_absence: last })?.title, "غاب حصة الشهر ده");
  assert.equal(absenceAlert({ month_absent: 2, last_absence: null })?.title, "غاب حصتين الشهر ده");
  assert.equal(absenceAlert({ month_absent: 12, last_absence: null })?.title, "غاب 12 حصة الشهر ده");
  // Last month's absence, still within the alert's two weeks.
  const old = absenceAlert({ month_absent: 0, last_absence: { ...last, starts_at: "2026-11-29T15:00:00Z", has_recording: true } });
  assert.deepEqual(old, { title: "غياب حصة الأحد 29 نوفمبر", body: "تسجيل الحصة موجود في الدروس." });
  assert.deepEqual([1, 2, 3, 10, 11].map(sessionsWord), ["حصة", "حصة", "حصص", "حصص", "حصة"]);
});

test("the three numbers", () => {
  const base = { month_attended: 9, month_total: 12, rank: 3, rank_of: 6 };
  const pct = parentStats({ ...base, average: { kind: "percent", value: 40, count: 2, max: null } }, level);
  assert.deepEqual(pct, [
    { n: "حضور الشهر", v: "75%", d: "9 من 12 حصة" },
    { n: "المتوسط", v: "40%", d: "محتاج متابعة" },
    { n: "الترتيب", v: "3", d: "من 6 بالنقط" },
  ]);
  assert.equal(parentStats({ ...base, average: { kind: "percent", value: 86, count: 3, max: null } }, level)[1]?.d, "متفوق");
  assert.deepEqual(parentStats({ ...base, average: { kind: "scaled", value: 640, count: 2, max: 800 } }, level)[1], { n: "المتوسط", v: "640", d: "من 800" });
  const empty = parentStats({ month_attended: 0, month_total: 0, average: null, rank: null, rank_of: null }, level);
  assert.deepEqual(empty.map((t) => [t.v, t.d]), [["—", "لسه مفيش حصص"], ["—", "لسه ما امتحنش"], ["—", "في الجروب"]]);
  assert.equal(parentStats({ ...base, month_attended: 8, month_total: 8, average: null }, level)[0]?.d, "8 من 8 حصص");
});

test("folder and stage bars", () => {
  // No group: the track's colour (design v2 Parent); with a group: the group's pair.
  assert.match(folderBackground({ group_color_key: null, track: "sat" }), /#123E82 34%.*#0A7C92$/);
  assert.match(folderBackground({ group_color_key: null, track: "est" }), /#0A4F6B 34%.*#0C8060$/);
  assert.match(folderBackground({ group_color_key: 4, track: "est" }), /#8E1838 34%.*#C2510A$/);
  // Foundation rule 1.3.6: the Basics bar stays full in Advanced only once every Basics lesson is watched.
  assert.deepEqual(stageSteps("advanced").map((t) => t.on), [false, true, false]);
  assert.deepEqual(stageSteps("advanced", true).map((t) => t.on), [true, true, false]);
  assert.deepEqual(stageSteps("basics").map((t) => t.on), [true, false, false]);
  assert.deepEqual(stageSteps(null).map((t) => t.n), ["البيزكس", "الأدفانسد", "الامتحان"]);
});

test("each request refreshes in its own session", () => {
  assert.deepEqual(sessionScope("/parent/overview?child_id=3"), { refreshPath: "/parent/auth/refresh", loginPage: "/parent/login" });
  assert.equal(sessionScope("/parent/children").loginPage, "/parent/login");
  assert.deepEqual(sessionScope("/me/dashboard"), { refreshPath: "/auth/refresh", loginPage: "/login" });
  assert.equal(sessionScope("/admin/students/4/parent-portal").loginPage, "/login");
  assert.equal(sessionScope("/parents-x").loginPage, "/login");
  assert.ok(NO_REFRESH_PATHS.has("/parent/auth/login") && NO_REFRESH_PATHS.has("/auth/login") && !NO_REFRESH_PATHS.has("/parent/overview"));
});
