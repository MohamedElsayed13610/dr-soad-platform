// Builder math: same counts as the server (backend tests/test_exam_builder_p3.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { availText, evenSplit, largestRemainder, sumText } from "../src/lib/builder.ts";

test("largest remainder matches the server", () => {
  assert.deepEqual(largestRemainder(20, [50, 30, 20]), [10, 6, 4]);
  assert.deepEqual(largestRemainder(7, [60, 40]), [4, 3]);
  assert.deepEqual(largestRemainder(10, [33, 33, 34]), [3, 3, 4]);
  assert.deepEqual(largestRemainder(5, [50, 50]), [3, 2]);
  assert.deepEqual(largestRemainder(3, [0, 100]), [0, 3]);
  assert.deepEqual(largestRemainder(10, [0, 0]), [0, 0]);
});

test("even split in fives adds up to 100", () => {
  assert.deepEqual(evenSplit(1), [100]);
  assert.deepEqual(evenSplit(3), [35, 35, 30]);
  assert.deepEqual(evenSplit(6), [20, 20, 15, 15, 15, 15]);
  for (let n = 1; n <= 25; n++) assert.equal(evenSplit(n).reduce((a, b) => a + b, 0), 100, `n=${n}`);
});

test("design wording", () => {
  assert.deepEqual(availText(6, 8), { text: "البنك فيه 6 بس — زوّد أسئلة", short: true });
  assert.deepEqual(availText(42, 10), { text: "42 سؤال في البنك", short: false });
  assert.deepEqual(sumText(100), { text: "مجموع النسب 100% — جاهز", ok: true });
  assert.equal(sumText(90).text, "مجموع النسب 90% — لازم يبقى 100%");
});

test("blueprints compare by value, not key order", async () => {
  const { sameBlueprint } = await import("../src/lib/builder.ts");
  const mine = { total: 10, lessons: [{ lesson_id: 2, percent: 60 }, { lesson_id: 3, percent: 40 }], difficulty: null };
  const fromJsonb = JSON.parse('{"total": 10, "lessons": [{"percent": 60, "lesson_id": 2}, {"percent": 40, "lesson_id": 3}], "difficulty": null}');
  assert.equal(sameBlueprint(mine, fromJsonb), true);
  assert.equal(sameBlueprint(mine, { ...mine, total: 15 }), false);
  assert.equal(sameBlueprint(mine, { ...mine, difficulty: { easy: 30, medium: 50, hard: 20 } }), false);
  assert.equal(sameBlueprint({ ...mine, difficulty: { hard: 20, easy: 30, medium: 50 } }, { ...mine, difficulty: { easy: 30, medium: 50, hard: 20 } }), true);
});
