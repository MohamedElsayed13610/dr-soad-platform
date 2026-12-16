// Exam screen wording (design Exam) and small rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answeredLabel, beadState, clockParts, examSubtitle, keyAction, questionLabel, submitSummary } from "../src/lib/exam-runner.ts";

test("design wording", () => {
  assert.equal(examSubtitle("basics", "basic"), "البيزكس · كويز");
  assert.equal(examSubtitle("advanced", "mock"), "الأدفانسد · موك");
  assert.equal(examSubtitle(null, "practice"), "مراجعة أخطائي");
  assert.equal(questionLabel(6, 20), "سؤال 7 من 20");
  assert.equal(answeredLabel(6, 20), "حلّيت 6 · فاضل 14");
});

test("clock", () => {
  assert.deepEqual(clockParts(18 * 60_000 + 42_000), ["18", "42"]);
  assert.deepEqual(clockParts(-5), ["00", "00"]);
  assert.deepEqual(clockParts(70 * 60_000 + 5_000), ["1", "10", "05"]);
});

test("beads, submit text, keys", () => {
  assert.equal(beadState(true, true), "current");
  assert.equal(beadState(false, true), "done");
  assert.equal(beadState(false, false), "todo");
  assert.equal(submitSummary(0, 0), "مش هينفع ترجع بعد التسليم.");
  assert.equal(submitSummary(3, 2), "لسه 3 سؤال من غير إجابة و2 متعلّمين «راجعه بعدين». مش هينفع ترجع بعد التسليم.");
  assert.deepEqual(keyAction("b"), { pick: "B" });
  assert.deepEqual(keyAction("ArrowLeft"), { move: 1 });
  assert.equal(keyAction("e"), null);
});
