// Mock exam rules (SPEC §6.2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { currentKey, mockBlueprint, naturalCompare, rangeError, readiness, tagRanges } from "../src/lib/mock.ts";
import type { ExamQuestionOut } from "../src/lib/types.ts";

const q = (position: number, lesson_id: number | null, correct: string | null = null, bank = false): ExamQuestionOut => ({
  id: position, question_type: "image_mcq", position, prompt_text: "", image_url: null, topic: "", difficulty: "medium", points: 1,
  choices: ["A", "B", "C", "D"].map((label, i) => ({ id: position * 10 + i, label, text: "", is_correct: label === correct })) as ExamQuestionOut["choices"],
  lesson_id, bank_question_id: bank ? position : null, explanation_text: "", explanation_image_url: null,
});

test("blueprint is read only for mocks", () => {
  const blueprint = { template: "est1_math", questions: 50, source_label: "EST يناير 2025" } as never;
  assert.deepEqual(mockBlueprint({ kind: "mock", blueprint }), { template: "est1_math", questions: 50, source_label: "EST يناير 2025" });
  assert.equal(mockBlueprint({ kind: "basic", blueprint }), null);
  assert.equal(mockBlueprint({ kind: "mock", blueprint: null }), null);
});

test("file names sort the way she numbered them", () => {
  assert.deepEqual(["q10.png", "q2.png", "Q1.png"].sort(naturalCompare), ["Q1.png", "q2.png", "q10.png"]);
});

test("readiness and the current key", () => {
  const qs = [q(2, 7, "B", true), q(1, 7, "A"), q(3, null)];
  assert.deepEqual(readiness(qs, 50), { images: 3, size: 50, full: false, keyed: 2, keyDone: false, tagged: 2, inBank: 1 });
  assert.equal(currentKey(qs), "AB");
  assert.equal(readiness([], 50).keyDone, false);
});

test("tags fold into ranges", () => {
  const qs = [q(1, 7), q(2, 7), q(3, 8), q(4, null), q(5, null), q(6, 7)];
  assert.deepEqual(
    tagRanges(qs).map((r) => [r.from_position, r.to_position, r.lesson_id]),
    [[1, 2, 7], [3, 3, 8], [4, 5, null], [6, 6, 7]],
  );
});

test("range rows are checked before sending", () => {
  assert.equal(rangeError(1, 5, 50), null);
  assert.equal(rangeError(6, 5, 50), "آخر سؤال لازم يبقى بعد أول سؤال");
  assert.equal(rangeError(1, 51, 50), "الموك فيه 50 سؤال بس");
  assert.equal(rangeError(0, 2, 50), "اكتبي أرقام الأسئلة");
  assert.equal(rangeError(1, 2, 0), "ارفعي الصور الأول");
});
