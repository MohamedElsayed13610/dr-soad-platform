import { test } from "node:test";
import assert from "node:assert/strict";
import { groupAverage, groupKpis, groupNote, lastSessions, moveText, needing, untested, weakLine, whyNeeded } from "../src/lib/group-file.ts";
import type { GroupFile, GroupFileMember } from "../src/lib/types.ts";

const m = (over: Partial<GroupFileMember>): GroupFileMember => ({
  student_id: 1, full_name: "Amr Ali", student_code: "DS-1", phone: "", address: "", points: 0, rank: 1, trend: 0, sticker: null,
  average: 80, exams: 2, last_change: 5, attendance: 90, lessons: {}, ...over,
});

const file = {
  members: [m({ full_name: "ليلى سمير", average: 90 }), m({ student_id: 2, average: 40 }), m({ student_id: 3, average: 70, attendance: 60 }), m({ student_id: 4, average: null })],
  exams: [
    { exam_id: 1, title: "Q1", kind: "basic", solved: 3, mean: 60, top_name: "ليلى", top: 90, low_name: "Amr", low: 40, below_half: 1 },
    { exam_id: 2, title: "Q2", kind: "basic", solved: 3, mean: 55, top_name: "ليلى", top: 85, low_name: "Amr", low: 30, below_half: 1 },
  ],
  sessions: [{ session_id: 1, title: "S", starts_at: "", attended: 3, marked: 4 }],
  lessons: [{ lesson_id: 1, title: "Linear", average: 70 }, { lesson_id: 2, title: "Circles", average: 35 }],
} as unknown as GroupFile;

test("who needs her and why, in the design's order", () => {
  // Foundation rule 1.3.12: no exam yet is counted apart, not as «محتاجين متابعة».
  assert.deepEqual(file.members.map(whyNeeded), ["", "المتوسط 40%", "الحضور 60%", ""]);
  assert.equal(whyNeeded(m({ last_change: -12 })), "آخر امتحان نزل 12");
  assert.equal(whyNeeded(m({ average: null, attendance: 50 })), "الحضور 50%");
  // The count and the list are the same students, however many.
  const many = { ...file, members: Array.from({ length: 7 }, (_, i) => m({ student_id: i + 1, average: 30 })) } as GroupFile;
  assert.equal(needing(many).length, 7);
  assert.equal(groupKpis(many).find((k) => k.name === "محتاجين متابعة")?.value, "7");
  assert.deepEqual(untested(file).map((x) => x.student_id), [4]);
});

test("the hero's number and note", () => {
  assert.equal(groupAverage(file), 67);
  assert.equal(groupNote(file), "ليلى في الصدارة بـ 90%. الجروب كله محتاج حصة مراجعة على Circles.");
  assert.equal(groupNote({ ...file, members: [m({ average: null })] }), "لسه مفيش نتايج. أول كويز هيوريكي مستواهم.");
  assert.equal(groupNote({ ...file, members: [] }), "الجروب مستني أول طالب.");
  // Foundation rule 1.3.5: never «يوسف في الصدارة بـ 0%».
  const zero = { ...file, members: [m({ full_name: "يوسف علي", average: 0 })], lessons: [] } as GroupFile;
  assert.doesNotMatch(groupNote(zero), /الصدارة/);
  assert.equal(groupKpis(zero).find((k) => k.name === "أعلى متوسط")?.value, "–");
  assert.equal(weakLine(file), "أضعف درس عند الجروب: Circles بمتوسط 35%");
});

test("six numbers and the leaderboard's movement words", () => {
  assert.deepEqual(groupKpis(file).map((k) => [k.name, k.value, k.note, k.tone]), [
    ["امتحنوا", "3", "من 4", "muted"],
    ["آخر امتحان", "55%", "نزل 5", "bad"],
    ["أعلى متوسط", "90%", "ليلى سمير", "muted"],
    ["الحضور", "75%", "آخر حصة", "muted"],
    ["فوق 80%", "1", "من 4", "muted"],
    ["محتاجين متابعة", "2", "من 4 · 1 من غير امتحانات", "muted"],
  ]);
  assert.deepEqual([1, 2, 5, 10, 12].map(lastSessions), ["آخر حصة", "آخر حصتين", "آخر 5 حصص", "آخر 10 حصص", "آخر 12 حصة"]);
  const one = { ...file, exams: file.exams.slice(0, 1), sessions: [] } as GroupFile;
  assert.deepEqual(groupKpis(one).slice(1, 4).map((k) => k.note), ["أول امتحان", "ليلى سمير", "لسه مفيش حصص"]);
  assert.deepEqual([null, 0, 1, 2, 5, -1, -3].map(moveText), ["جديد", "ثابت", "طلع مركز", "طلع مركزين", "طلع 5 مراكز", "نزل مركز", "نزل 3 مراكز"]);
});
