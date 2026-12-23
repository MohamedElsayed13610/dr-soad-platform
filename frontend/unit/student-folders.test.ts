import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_GROUP_PAIR, folderNote, folderOf, parseFolderFilters, pickedText, studentsSub } from "../src/lib/student-folders.ts";
import { groupPair } from "../src/lib/object-palette.ts";
import type { StudentRow } from "../src/lib/types.ts";

const row: StudentRow = {
  id: 5, full_name: "يوسف خالد", student_code: "DS-000005", email: null, grade_level: "G11", effective_subscription: "active",
  guardian_phone: "01000000001", phone: "0100 123 4567", address: "المقطم", is_active: true, last_login_at: null,
  groups_count: 1, courses_count: 1, group_id: 2, group_name: "EST بيزكس · السبت", group_color: 1, points: 600,
  sticker: "شاطر", average_percent: 72,
};

test("a student row becomes a folder with the group's colours", () => {
  const f = folderOf(row);
  assert.equal(f.groupName, "EST بيزكس · السبت");
  assert.deepEqual(f.pair, groupPair(1));
  assert.equal(f.sticker, "شاطر");
  assert.equal(f.level, 72);
  assert.equal(f.note, undefined);
  const loner = folderOf({ ...row, group_id: null, group_name: null, group_color: null, sticker: null, average_percent: null, phone: "", address: "" });
  assert.equal(loner.groupName, "من غير جروب");
  assert.deepEqual(loner.pair, NO_GROUP_PAIR);
  assert.equal(loner.sticker, "لسه بادئ");
  assert.equal(loner.phone, undefined);
});

test("the sheet shows what the teacher must act on, account first", () => {
  assert.equal(folderNote({ is_active: false, effective_subscription: "expired" }), "الحساب مقفول");
  assert.equal(folderNote({ is_active: true, effective_subscription: "expired" }), "الاشتراك خلص");
  assert.equal(folderNote({ is_active: true, effective_subscription: "pending" }), "اشتراكه مستني مراجعة");
  assert.equal(folderNote({ is_active: true, effective_subscription: "active" }), null);
});

test("filters come from the URL, bad values are dropped", () => {
  assert.deepEqual(parseFolderFilters(new URLSearchParams("subscription=expired&page=2")), { group_id: undefined, no_group: undefined, subscription: "expired", page: 2 });
  assert.deepEqual(parseFolderFilters(new URLSearchParams("no_group=1&group=x&subscription=nope&page=-1")), { group_id: undefined, no_group: true, subscription: undefined, page: 1 });
  assert.equal(parseFolderFilters(new URLSearchParams("group=7")).group_id, 7);
  assert.equal(studentsSub(24, false), "24 طالب");
  assert.equal(studentsSub(0, false), "لسه مفيش طلبة");
  assert.equal(studentsSub(24, true), "دوسي على الفولدرات اللي عايزة تنقليها");
  assert.equal(pickedText(0), "لسه ما اخترتيش حد");
  assert.equal(pickedText(2), "اخترتي طالبين");
});
