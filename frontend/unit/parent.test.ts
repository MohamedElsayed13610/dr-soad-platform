import assert from "node:assert/strict";
import { test } from "node:test";
import { absenceTitle, averageCard, dayLabel, examScore, renewMessage, stageNote, subscriptionLine, trackLine, whatsappWithText } from "../src/lib/parent.ts";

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
