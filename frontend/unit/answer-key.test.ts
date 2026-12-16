// The live key preview follows the server parser's formats (backend tests/test_answer_key.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { keyPreview, parseAnswerKey } from "../src/lib/answer-key.ts";

test("formats the server accepts", () => {
  for (const raw of ["BCAD", "b c a d", "B,C,A,D", "B\nC\nA\nD", "1-B 2-C 3-A 4-D", "1)B 2)C 3)A 4)D", "4.D 3.A 2.C 1.B", "1:B 2:C 3:A 4:D"]) {
    assert.deepEqual(parseAnswerKey(raw), { letters: ["B", "C", "A", "D"], error: null }, raw);
  }
});

test("rejects what the server rejects", () => {
  assert.ok(parseAnswerKey("").error);
  assert.ok(parseAnswerKey("ABE").error);
  assert.ok(parseAnswerKey("1-A 3-B").error);
  assert.ok(parseAnswerKey("1-A 1-B").error);
});

test("preview state matches the design's wording", () => {
  assert.deepEqual(keyPreview("ABDC", 4).state, "4 إجابة · مطابقة لعدد الصور");
  assert.equal(keyPreview("ABDC", 4).ready, true);
  assert.equal(keyPreview("ABD", 4).state, "3 إجابة · المفروض 4");
  const bad = keyPreview("ABXZ", 4);
  assert.equal(bad.state, "2 حرف مش من A إلى D");
  assert.deepEqual(bad.chips.map((c) => c.ok), [true, true, false, false]);
  assert.equal(keyPreview("", 3).ready, false);
  assert.equal(keyPreview("AB", 0).state, "2 إجابة · لسه مفيش صور");
});
