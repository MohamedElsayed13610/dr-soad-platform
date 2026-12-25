import { test } from "node:test";
import assert from "node:assert/strict";
import { activityRows, againstGroup, closedText, fileKpis, fileNote, levelWord } from "../src/lib/student-file.ts";
import type { StudentFile } from "../src/lib/types.ts";

const base: StudentFile = {
  trend: [], average: 62, group_average: 65, best_percentage: 80, best_title: "Quiz 3", last_percentage: 58, last_change: -12,
  exams_count: 4, correct: 30, wrong: 8, skipped: 2, seconds_per_question: 74, mistakes_total: 10, mistakes_closed: 4,
  lessons: [
    { lesson_id: 1, title: "Linear", percentage: 90, easy: 100, medium: 85, hard: null },
    { lesson_id: 2, title: "Ratios", percentage: 45, easy: 60, medium: 40, hard: 20 },
    { lesson_id: 3, title: "Circles", percentage: 30, easy: null, medium: 30, hard: null },
  ],
  days: [], stickers: [], next_sticker: null,
};

test("the big number's word and the handwritten note", () => {
  assert.deepEqual([levelWord(null), levelWord(85), levelWord(50), levelWord(49)], ["لسه من غير امتحانات", "متفوق", "ماشي كويس", "محتاج متابعة"]);
  assert.equal(fileNote("ليلى سمير", base), "آخر امتحان نزل 12 درجة. أقوى درس Linear، والمراجعة المطلوبة على Circles وRatios.");
  assert.equal(fileNote("ليلى سمير", { ...base, average: null }), "ليلى لسه في الأول. كويز صغير هيوريكي البداية منين.");
  assert.equal(fileNote("ليلى", { ...base, last_change: 0, lessons: base.lessons.map((l) => ({ ...l, percentage: 85 })) }), "أقوى درس Linear، ومستواه كويس في كل الدروس.");
  // Foundation rule 1.3.5: «Lesson 1 11%» is never «أقوى درس».
  const low = { ...base, last_change: 0, lessons: [{ ...base.lessons[0]!, percentage: 11 }, { ...base.lessons[1]!, percentage: 0 }] };
  assert.equal(fileNote("ليلى", low), "المراجعة المطلوبة على Ratios وLinear.");
});

test("the six numbers under the hero", () => {
  const kpis = fileKpis({ points: { points: 600, rank: 3, of: 12 } }, base);
  assert.deepEqual(kpis.map((k) => [k.name, k.value, k.note, k.tone]), [
    ["متوسط الجروب", "65%", "الطالب 62%", "muted"],
    ["أعلى سكور", "80%", "Quiz 3", "muted"],
    ["آخر امتحان", "58%", "نزل 12", "bad"],
    ["الترتيب بالنقط", "3", "من 12", "muted"],
    ["أسئلة اتحلت", "38", "في 4 امتحان", "muted"],
    ["وقت السؤال", "74", "ثانية في المتوسط", "muted"],
  ]);
  assert.equal(closedText(base), "اتراجع واتقفل 4 من 10 سؤال فيهم غلط");
  assert.equal(closedText({ ...base, mistakes_total: 0 }), "مفيش أخطاء لسه");
  assert.deepEqual([againstGroup(70, 64), againstGroup(60, 64), againstGroup(64, 64), againstGroup(1, null)], [
    { text: "أعلى بـ 6", up: true }, { text: "أقل بـ 4", up: false }, { text: "زيهم", up: true }, null,
  ]);
});

test("eight weeks of practice: a row per weekday, a column per week, thirds of the busiest day", () => {
  const days = Array.from({ length: 56 }, (_, i) => ({ day: new Date(Date.UTC(2026, 9, 31 + i)).toISOString().slice(0, 10), answered: i === 0 ? 30 : i === 7 ? 10 : 0 }));
  const rows = activityRows(days, "2026-12-20");
  assert.equal(rows.length, 7);
  assert.equal(rows[0]!.name, "السبت");
  assert.deepEqual(rows[0]!.cells.slice(0, 3).map((c) => c.level), [3, 1, 0]);
  assert.ok(rows.every((r) => r.cells.length === 8));
  assert.equal(rows[6]!.cells[7]!.future, true);
  assert.match(rows[0]!.cells[0]!.label, /30 سؤال/);
});
