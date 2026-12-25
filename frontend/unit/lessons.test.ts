import assert from "node:assert/strict";
import { test } from "node:test";
import { advanceReached, cardView, clock, coverGradient, lessonName, nextSpeed, prizeLabel, seekLimit, seenLine, speedLabel, SPEEDS, watermarkText, youtubeId } from "../src/lib/lessons.ts";
import type { LessonCard } from "../src/lib/types.ts";

const card = (over: Partial<LessonCard> = {}): LessonCard => ({
  id: 7, number: 3, title: "Quadratics", unit: "Algebra", duration_minutes: 20, state: "new",
  position_s: 0, percent: 0, counts: true, has_video: true, paid: 0, ...over,
});

test("clock writes video times as the design does", () => {
  assert.equal(clock(0), "0:00");
  assert.equal(clock(247.9), "4:07");
  assert.equal(clock(3729), "1:02:09");
  assert.equal(clock(Number.NaN), "0:00");
});

test("the seen line under «الدروس»", () => {
  assert.equal(seenLine(2, 8, 20), "شفت 2 من 8، وكل درس جديد بـ 20 نقطة");
  assert.equal(seenLine(2, 8, null), "شفت 2 من 8");
  assert.equal(seenLine(8, 8, 20), "خلصت كل الدروس");
  assert.equal(seenLine(0, 0, 20), "");
});

test("notebook states: new, in progress, watched", () => {
  const fresh = cardView(card(), 20);
  assert.deepEqual([fresh.state, fresh.tag, fresh.button, fresh.ribbon], ["جديد", "+20 نقطة", "شوف الدرس", false]);
  assert.equal(fresh.buttonAria, "شوف الدرس: Lesson 3، Quadratics");

  const mid = cardView(card({ state: "mid", position_s: 455, percent: 35 }), 20);
  assert.deepEqual([mid.state, mid.button, mid.ribbon, mid.progressAria], ["واقف عند 7:35", "كمّل الدرس", true, "شفت 35%"]);

  const done = cardView(card({ state: "done", percent: 100, paid: 20 }), 20);
  assert.deepEqual([done.state, done.tag, done.stamp, done.button], ["اتشاف", "خدت الـ 20 ✓", true, "شوفه تاني"]);
});

test("a lesson with no video: not watched, no points, «التسجيل لسه ما نزلش» (foundation rule 1.3.7)", () => {
  const none = cardView(card({ has_video: false }), 20);
  assert.deepEqual([none.state, none.tag, none.stamp, none.ribbon], ["التسجيل لسه ما نزلش", null, false, false]);
  // Even a stale "done" row from before.
  assert.deepEqual([cardView(card({ has_video: false, state: "done", paid: 20 }), 20).stamp], [false]);
});

test("a watched notebook's stamp shows what it paid, not today's value", () => {
  assert.equal(cardView(card({ state: "done", paid: 20 }), 35).tag, "خدت الـ 20 ✓");
  assert.equal(cardView(card({ state: "done", paid: 20 }), null).tag, "خدت الـ 20 ✓"); // switched off since
  assert.equal(cardView(card({ state: "done", paid: 0 }), 20).tag, null); // finished before points existed
});

test("no points tag on review lessons, untracked videos, or before points exist", () => {
  assert.equal(cardView(card({ counts: false }), 20).tag, null);
  assert.equal(cardView(card(), null).tag, null);
  assert.equal(cardView(card({ state: "done" }), 0).tag, null);
});

test("the prize pill on the lesson page", () => {
  assert.equal(prizeLabel({ tracked: true, completed: false, isReview: false, gain: 20 }), "شوفه للآخر وخد 20 نقطة");
  assert.equal(prizeLabel({ tracked: true, completed: true, isReview: false, gain: 20, paid: 20 }), "نقط الدرس ده معاك");
  assert.equal(prizeLabel({ tracked: true, completed: true, isReview: false, gain: 20, paid: 0 }), "اتشاف ✓");
  assert.equal(prizeLabel({ tracked: false, completed: false, isReview: true, gain: 20 }), "مراجعة");
  assert.equal(prizeLabel({ tracked: false, completed: false, isReview: false, gain: 20 }), null);
  assert.equal(prizeLabel({ tracked: true, completed: true, isReview: false, gain: null }), "اتشاف ✓");
});

test("speeds run from 0.75x to 2x and come back round", () => {
  assert.deepEqual([...SPEEDS].sort(), [0.75, 1, 1.25, 1.5, 2]);
  let rate = 1;
  const seen = [];
  for (let i = 0; i < SPEEDS.length; i++) { rate = nextSpeed(rate); seen.push(speedLabel(rate)); }
  assert.deepEqual(seen, ["1.25x", "1.5x", "2x", "0.75x", "1x"]);
  assert.equal(nextSpeed(3), 1);
});

test("a first watch can't seek past what was watched; a watched lesson can", () => {
  assert.equal(seekLimit(600, 120, false), 120);
  assert.equal(seekLimit(60, 120, false), 60);
  assert.equal(seekLimit(600, 120, true), 600);
});

test("only playing moves the reached point, not seeking", () => {
  let reached = 100;
  reached = advanceReached(reached, 100, 100.3); // playing
  assert.equal(reached, 100.3);
  reached = advanceReached(reached, 100.3, 400); // a jump forward
  assert.equal(reached, 100.3);
  reached = advanceReached(reached, 400, 400.25); // playing on from beyond the reached point
  assert.equal(reached, 100.3);
  reached = advanceReached(reached, 50, 50.25); // a replay behind it
  assert.equal(reached, 100.3);
  reached = advanceReached(reached, 100.3, 101); // at 2x
  assert.equal(reached, 101);
});

test("youtube ids come from the embed URL only", () => {
  assert.equal(youtubeId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=3"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://drive.google.com/file/d/abc/preview"), null);
  assert.equal(youtubeId(null), null);
});

test("the watermark has code, name and date", () => {
  assert.equal(watermarkText("DS-000005", "منى", new Date(2026, 11, 22)), "DS-000005 · \u2068منى\u2069 · 22/12/2026");
  assert.equal(watermarkText(null, "Mona", new Date(2026, 0, 3)), "\u2068Mona\u2069 · 03/01/2026");
  assert.equal(watermarkText("DS-000005", null, new Date(2026, 0, 3)), "DS-000005 · 03/01/2026");
});

test("covers cycle through the eight design colours", () => {
  assert.equal(coverGradient(1), coverGradient(9));
  assert.notEqual(coverGradient(1), coverGradient(2));
  assert.match(coverGradient(1), /#0C8060$/);
});

test("lesson names: Lesson N and its topic, never twice", () => {
  assert.deepEqual(lessonName(3, "Quadratics"), { heading: "Lesson 3", topic: "Quadratics", full: "Lesson 3 · Quadratics" });
  assert.deepEqual(lessonName(2, "Lesson 2"), { heading: "Lesson 2", topic: null, full: "Lesson 2" });
  assert.deepEqual(lessonName(2, "lesson 7: Ratios"), { heading: "lesson 7: Ratios", topic: null, full: "lesson 7: Ratios" });
  assert.equal(cardView(card({ title: "Lesson 3" }), null).buttonAria, "شوف الدرس: Lesson 3");
});
