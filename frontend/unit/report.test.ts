// Result report rules (SPEC §6.4, design Result).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  badges, bestAndWorst, bigScore, correctOf, gradeWord, groupByLevel, insights, lessonCells, level, shareText, stickerText, toImprove,
} from "../src/lib/report.ts";
import type { AttemptReport, ReportLesson } from "../src/lib/types.ts";

const lesson = (name: string, correct: number, total: number): ReportLesson => ({
  key: name, lesson_id: null, name, correct, wrong: total - correct, skipped: 0, total, percentage: Math.round((correct * 100) / total),
});

const report = (over: Partial<AttemptReport> = {}): AttemptReport => ({
  attempt_id: 1, exam_id: 1, exam_title: "Quiz · Linear Equations", exam_kind: "basic", course_stage: "basics", student_name: "S",
  submitted_at: null, score_points: 9, total_points: 10, percentage: 90, passed: true, correct: 9, wrong: 1, skipped: 0, total: 10,
  scaled_score: null, scaled_base: 300, scaled_per_correct: 10, scaled_max: 800, exam_average: 70, mistakes_added: 1,
  lessons: [lesson("Functions", 4, 4), lesson("Percentages", 5, 6)], questions: [], ...over,
});

test("levels and words", () => {
  assert.deepEqual([level(80), level(79), level(50), level(49)], ["mastered", "work", "work", "improve"]);
  assert.deepEqual([gradeWord(95), gradeWord(85), gradeWord(65), gradeWord(30)], ["Excellent", "Very good", "Good", "Keep going"]);
  assert.deepEqual([stickerText(90), stickerText(60), stickerText(20)], ["خد قلبي", "برافو عليك", "المرة الجاية أحسن"]);
});

test("badges are earned", () => {
  assert.deepEqual(badges(report()).map((b) => b.text), ["Excellent!", "High scorer", "Above average", "No skips", "Functions Pro", "Perfect lesson"]);
  const low = report({ percentage: 40, skipped: 2, exam_average: 40, lessons: [lesson("Ratios", 1, 3)] });
  assert.deepEqual(badges(low), []);
});

test("insights", () => {
  assert.deepEqual(insights(report()).map((i) => i.text), [
    "جاوبت 9 من 10 صح (90%)", "أقوى درس: Functions (100%)", "محتاج تراجع: Percentages (83%)", "درجتك: 9 / 10",
  ]);
  const one = insights(report({ lessons: [lesson("Ratios", 2, 2)] }));
  assert.equal(one.length, 3); // no "محتاج تراجع" for the only, perfect lesson
});

test("big score: points for Basics, scaled for mocks", () => {
  const basic = bigScore(report());
  assert.deepEqual([basic.num, basic.of, basic.formula, basic.max], ["9", " / 10", "9 سؤال صح من 10", "10"]);
  const mock = bigScore(report({ exam_kind: "mock", scaled_score: 690, correct: 39, total: 50 }));
  assert.deepEqual([mock.num, mock.of, mock.formula, mock.title], ["690", " / 800", "39 صح × 10 + 300 = 690", "السكور التقديري"]);
  assert.equal(mock.bar, 0.78);
});

test("lesson lists", () => {
  const ls = [lesson("A", 1, 4), lesson("B", 3, 4), lesson("C", 2, 2), lesson("D", 2, 3)];
  const { best, worst } = bestAndWorst(ls);
  assert.deepEqual(best.map((l) => l.name), ["C", "B", "D"]);
  assert.deepEqual(worst.map((l) => l.name), ["A"]);
  assert.deepEqual(toImprove(ls).map((l) => l.name), ["A", "D", "B"]);
  assert.deepEqual(Object.values(groupByLevel(ls)).map((g) => g.map((l) => l.name)), [["C"], ["B", "D"], ["A"]]);
  assert.deepEqual(lessonCells(lesson("X", 2, 3)), ["correct", "correct", "miss"]);
  assert.equal(correctOf(lesson("X", 2, 3)), "2 صح من 3");
  assert.equal(shareText(report(), "د. سعاد"), "جبت 90% في «Quiz · Linear Equations» مع د. سعاد");
});
