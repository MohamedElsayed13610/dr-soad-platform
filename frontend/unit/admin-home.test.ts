import assert from "node:assert/strict";
import { test } from "node:test";
import { examDeadline, greeting, groupBox, homeTitle, solvedText, todayState } from "../src/lib/admin-home.ts";
import type { AdminTodaySession, GroupCard } from "../src/lib/types.ts";

test("the admin home title says what today holds", () => {
  assert.equal(homeTitle(2, 1), "النهارده عندك حصتين وامتحان مفتوح");
  assert.equal(homeTitle(1, 0), "النهارده عندك حصة");
  assert.equal(homeTitle(0, 3), "النهارده عندك 3 امتحانات مفتوحة");
  assert.equal(homeTitle(0, 0), "النهارده مفيش حصص ولا امتحانات مفتوحة");
  assert.equal(greeting(new Date("2026-12-23T06:00:00Z")), "صباح الخير"); // 8:00 Cairo
  assert.equal(greeting(new Date("2026-12-23T15:00:00Z")), "مساء الخير");
});

test("a session of today: later, on now, attendance to close, done", () => {
  const s: AdminTodaySession = {
    id: 7, title: "Functions", course_title: "EST", group_name: "G", group_color: 1,
    starts_at: "2026-12-23T15:00:00Z", ends_at: "2026-12-23T16:30:00Z", finalized: false,
  };
  const later = todayState(s, Date.parse("2026-12-23T10:00:00Z"));
  assert.equal(later.tone, "later");
  assert.match(later.word, /^الساعة 5:00/);
  assert.deepEqual(todayState(s, Date.parse("2026-12-23T15:30:00Z")), { word: "شغالة دلوقتي", tone: "live", href: "/admin/attendance/7" });
  assert.deepEqual(todayState(s, Date.parse("2026-12-23T17:00:00Z")), { word: "اقفلي الحضور", tone: "close", href: "/admin/attendance/7" });
  assert.equal(todayState({ ...s, finalized: true }, Date.parse("2026-12-23T17:00:00Z")).word, "خلصت");
});

test("an open exam's deadline and hand-ins", () => {
  const now = Date.parse("2026-12-23T10:00:00Z");
  assert.equal(examDeadline({ ends_at: null }, now), "مفتوح على طول");
  assert.match(examDeadline({ ends_at: "2026-12-23T19:00:00Z" }, now), /^بيقفل النهارده 9:00/);
  assert.match(examDeadline({ ends_at: "2026-12-24T19:00:00Z" }, now), /^بيقفل الخميس 24 ديسمبر، 9:00/);
  assert.equal(solvedText({ solved: 2, eligible: 3 }), "سلّموا 2 من 3");
  assert.equal(solvedText({ solved: 0, eligible: 0 }), "سلّموا 0");
});

test("a group card becomes a file box with the design's counts", () => {
  const card: GroupCard = {
    id: 1, name: "EST بيزكس · السبت", schedule_text: "السبت · 5:00 م", course_id: 1, course_title: "EST Basics",
    track: "est", stage: "basics", members_count: 7, progress_done: 1, progress_total: 4, progress_percent: 25,
    attendance_percent: 83, average_percent: 71.4, color_key: 2,
  };
  const box = groupBox(card);
  assert.equal(box.progressText, "خلصوا 1 من 4 دروس");
  assert.deepEqual(box.counts, ["7 طلبة", "حضور 83%", "متوسط 71%"]);
  // Foundation rule 1.3.1: the stage is its own label, from the stage field, whatever the name says.
  assert.equal(groupBox({ ...card, name: "بيزكس 2", stage: "advanced" }).stage, "EST · أدفانسد");
  assert.equal(groupBox({ ...card, stage: null }).stage, null);
  assert.equal(groupBox({ ...card, stage: "advanced", members_count: 2, attendance_percent: null, average_percent: null }).progressText, "حلّوا 1 من 4 امتحانات");
  assert.deepEqual(groupBox({ ...card, members_count: 0, attendance_percent: null, average_percent: null }).counts, ["لسه فاضي", "حضور —", "متوسط —"]);
});
