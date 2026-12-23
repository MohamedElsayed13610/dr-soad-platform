import { test } from "node:test";
import assert from "node:assert/strict";
import { announcementTarget } from "../src/lib/announcements.ts";

test("an announcement names everyone, its stage or its group", () => {
  const base = { course_title: null, group_name: null, track: null, stage: null } as const;
  assert.equal(announcementTarget({ ...base, target_type: "all" }), "كل الطلبة");
  assert.equal(announcementTarget({ ...base, target_type: "course", track: "sat", stage: "advanced", course_title: "SAT Math — Advanced" }), "SAT · أدفانسد");
  assert.equal(announcementTarget({ ...base, target_type: "course", course_title: "Old course" }), "Old course");
  assert.equal(announcementTarget({ ...base, target_type: "group", group_name: "G1 Sat" }), "G1 Sat");
});
