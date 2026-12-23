import { test } from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_LIST, parseLines, saveAllLabel } from "../src/lib/quick-add.ts";

test("a pasted list splits into a name and a phone per line", () => {
  assert.deepEqual(parseLines(SAMPLE_LIST).map(({ full_name, phone }) => [full_name, phone]), [
    ["ملك إيهاب", "0100 000 0021"],
    ["يحيى سامح", "01000000022"],
    ["مريم عادل", "0100 000 0008"],
    ["جنى حسام", ""],
  ]);
  assert.deepEqual(parseLines("01000000031\tأحمد علي\n\n  \nسارة، ٠١٠٠٠٠٠٠٠٣٢")
    .map(({ full_name, phone }) => [full_name, phone]), [["أحمد علي", "01000000031"], ["سارة", "٠١٠٠٠٠٠٠٠٣٢"]]);
});

test("the save button says how many go in and how many stay", () => {
  assert.equal(saveAllLabel(0, 3), "لسه مفيش حد جاهز");
  assert.equal(saveAllLabel(2, 4), "ضيفي طالبين وسيبي 2 للمراجعة");
  assert.equal(saveAllLabel(3, 3), "ضيفي 3 طلبة");
  assert.equal(saveAllLabel(1, 1), "ضيفي طالب واحد");
});
