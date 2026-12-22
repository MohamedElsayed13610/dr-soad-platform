import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStageKey, stageKey, stageLabel } from "../src/lib/courses.ts";
import { groupFormError, pickedLabel, studentCount } from "../src/lib/groups.ts";

test("students counted as the v2 design does", () => {
  assert.equal(studentCount(0), "لسه فاضي");
  assert.equal(studentCount(1), "طالب واحد");
  assert.equal(studentCount(2), "طالبين");
  assert.equal(studentCount(7), "7 طلبة");
  assert.equal(pickedLabel(0), "لسه ما اخترتيش حد");
  assert.equal(pickedLabel(3), "اخترتي 3 طلبة");
});

test("group form errors use the design's wording", () => {
  assert.equal(groupFormError(null), "");
  assert.equal(groupFormError({ code: "GROUP_NAME_TAKEN", message: "اسم المجموعة مستخدم بالفعل" }), "فيه جروب بالاسم ده");
  assert.match(groupFormError({ code: "STAGE_DUPLICATED", message: "x" }), /متسجلة أكتر من مرة/);
  assert.equal(groupFormError({ code: "OTHER", message: "رسالة" }), "رسالة");
  assert.equal(groupFormError(new Error("")), "حصلت مشكلة، جربي تاني");
});

test("stage keys round-trip and labels match the API", () => {
  assert.equal(stageKey("sat", "advanced"), "sat:advanced");
  assert.deepEqual(parseStageKey("est:basics"), { track: "est", stage: "basics" });
  assert.equal(parseStageKey(""), null);
  assert.equal(parseStageKey("est:middle"), null);
  assert.equal(stageLabel("est", "basics"), "EST · بيزكس");
  assert.equal(stageLabel("sat", "advanced"), "SAT · أدفانسد");
});
