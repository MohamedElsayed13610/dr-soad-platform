import assert from "node:assert/strict";
import { test } from "node:test";
import { countdown, donut, lateAfter, liveChip, pastLabel, phaseOf, shortTime, weekStrip, whenLabel } from "../src/lib/live.ts";

const now = Date.parse("2026-12-12T12:45:24Z"); // Saturday 12 Dec, 14:45:24 Cairo
const session = { starts_at: "2026-12-12T15:00:00Z", ends_at: "2026-12-12T16:30:00Z", join_opens_at: "2026-12-12T14:50:00Z" };

test("phase moves upcoming → open → live → ended", () => {
  assert.equal(phaseOf(session, now), "upcoming");
  assert.equal(phaseOf(session, Date.parse("2026-12-12T14:55:00Z")), "open");
  assert.equal(phaseOf(session, Date.parse("2026-12-12T15:08:00Z")), "live");
  assert.equal(phaseOf(session, Date.parse("2026-12-12T16:31:00Z")), "ended");
});

test("countdown boxes and labels", () => {
  assert.deepEqual(countdown(session.starts_at, now), [{ v: "02", l: "ساعة" }, { v: "14", l: "دقيقة" }, { v: "36", l: "ثانية" }]);
  assert.deepEqual(countdown("2026-12-15T15:00:00Z", now).map((b) => b.l), ["أيام", "ساعة", "دقيقة"]);
  assert.deepEqual(countdown("2026-12-12T10:00:00Z", now)[2], { v: "00", l: "ثانية" });
  assert.equal(whenLabel(session.starts_at, now), "النهارده 5:00 م");
  assert.equal(whenLabel("2026-12-13T15:00:00Z", now), "بكره 5:00 م");
  assert.equal(whenLabel("2026-12-16T15:00:00Z", now), "الأربعاء 16 ديسمبر 5:00 م");
  assert.equal(liveChip(session.starts_at, Date.parse("2026-12-12T15:08:30Z")), "لايف دلوقتي · بدأت من 8 دقايق");
  assert.equal(lateAfter(session.starts_at, 15), "5:15 م");
  assert.equal(shortTime("2026-12-12T15:30:00Z"), "5:30 م");
});

test("the week strip starts today and places sessions and exams", () => {
  const week = weekStrip([
    { kind: "session", title: "Systems", starts_at: session.starts_at },
    { kind: "session", title: "Inequalities", starts_at: "2026-12-15T15:00:00Z" },
    { kind: "exam", title: "كويز Linear", starts_at: "2026-12-17T08:00:00Z" },
  ], now);
  assert.deepEqual(week.map((d) => `${d.day} ${d.date}`), ["السبت 12", "الأحد 13", "الاثنين 14", "الثلاثاء 15", "الأربعاء 16", "الخميس 17", "الجمعة 18"]);
  assert.equal(week[0]?.today, true);
  assert.deepEqual(week[0]?.items, [{ kind: "session", text: "Systems · 5 م", today: true }]);
  assert.deepEqual(week[5]?.items, [{ kind: "exam", text: "كويز Linear", today: false }]);
});

test("past labels and the attendance donut", () => {
  assert.equal(pastLabel("late", 18), "متأخر 18 د");
  assert.equal(pastLabel("absent", null), "غبت");
  const d = donut({ present: 21, late: 2, absent: 1, excused: 0 });
  assert.equal(d.total, 24);
  assert.equal(d.rate, 96);
  assert.deepEqual(d.arcs.map((a) => a.key), ["present", "late", "absent"]);
  assert.equal(d.parts.length, 3);
  assert.equal(donut({ present: 0, late: 0, absent: 0, excused: 0 }).rate, null);
});
