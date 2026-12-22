// «أخطائي» rules (SPEC §7, design Student-Mistakes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { available, clampCount, groupByLesson, headline, sourceParts, streakDots, toggle } from "../src/lib/mistakes.ts";
import type { MistakeItem, MistakeLesson } from "../src/lib/types.ts";

const lessons: MistakeLesson[] = [
  { lesson_id: 2, title: "Linear Equations", open: 9 },
  { lesson_id: 3, title: "Ratios", open: 4 },
  { lesson_id: 0, title: "من غير درس", open: 1 },
];

const item = (id: number, lesson_id: number, over: Partial<MistakeItem> = {}): MistakeItem => ({
  id, lesson_id, lesson_title: "", prompt_text: "2x+3=7", image_url: null, your_label: "A", correct_label: "B",
  source_exam_title: "Dec EST Mock", source_position: 24, correct_streak: 0, ...over,
});

test("headline", () => {
  assert.equal(headline(23), "23 سؤال مستنيينك تقفلهم");
  assert.equal(headline(0), "مفيش أسئلة مستنياك");
});

test("available questions come from the chosen lessons, capped at 50", () => {
  assert.equal(available(lessons, [2]), 9);
  assert.equal(available(lessons, [2, 3, 0]), 14);
  assert.equal(available([{ lesson_id: 1, title: "x", open: 80 }], [1]), 50);
  assert.equal(available(lessons, []), 0);
});

test("count stays between 1 and the available questions", () => {
  assert.equal(clampCount(10, 4), 4);
  assert.equal(clampCount(10, 14), 10);
  assert.equal(clampCount(0, 14), 1);
  assert.equal(clampCount(10, 0), 0);
});

test("toggle keeps at least one lesson picked", () => {
  assert.deepEqual(toggle([2], 3), [2, 3]);
  assert.deepEqual(toggle([2, 3], 2), [3]);
  assert.deepEqual(toggle([3], 3), [3]);
});

test("cards are grouped in the lessons' order, empty groups dropped", () => {
  const groups = groupByLesson(lessons, [item(1, 3), item(2, 2), item(3, 3)]);
  assert.deepEqual(groups.map((g) => [g.lesson.lesson_id, g.items.map((i) => i.id)]), [[2, [2]], [3, [1, 3]]]);
});

test("source line and streak dots", () => {
  assert.deepEqual(sourceParts(item(1, 2)), { title: "Dec EST Mock", question: " · س 24" });
  assert.deepEqual(sourceParts(item(1, 2, { source_position: null })), { title: "Dec EST Mock", question: "" });
  assert.deepEqual(sourceParts(item(1, 2, { source_exam_title: null })), { title: "", question: "" });
  assert.deepEqual(streakDots(1, 2), [true, false]);
  assert.deepEqual(streakDots(0, 2), [false, false]);
});
