// The exam report's rules (PHASE-R R6, design v2 Exams `report`; SPEC §6.4).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bigNumber, byDifficulty, byTopic, questionRow, reportDate, reportFacts, reportLevel, reportNotes, reportTitle, resultBarLabel,
  resultParts, scaledBlock, shareText, timeUsed,
} from "../src/lib/report.ts";
import type { AttemptReport, ReportLesson, ReportQuestion } from "../src/lib/types.ts";

const lesson = (name: string, correct: number, total: number): ReportLesson => ({
  key: name, lesson_id: null, name, correct, wrong: total - correct, skipped: 0, total, percentage: Math.round((correct * 100) / total),
});

const report = (over: Partial<AttemptReport> = {}): AttemptReport => ({
  attempt_id: 1, exam_id: 1, exam_title: "Quadratics", exam_kind: "basic", course_stage: "basics", student_name: "S",
  submitted_at: "2026-12-16T10:00:00Z", score_points: 6, total_points: 10, percentage: 60, passed: true, correct: 6, wrong: 3, skipped: 1,
  total: 10, scaled_score: null, scaled_base: 300, scaled_per_correct: 10, scaled_max: 800, exam_average: 70, mistakes_added: 1,
  time_used_s: 700, duration_minutes: 15, group_rank: 4, group_size: 6, group_average: 72,
  lessons: [lesson("Factoring", 3, 3), lesson("Vertex form", 1, 2), lesson("Word problems", 0, 3)], questions: [], ...over,
});

const question = (id: number, result: ReportQuestion["result"], over: Partial<ReportQuestion> = {}): ReportQuestion => ({
  id, position: id, lesson_key: "l1", lesson_name: "Factoring", prompt_text: null, image_url: null,
  choices: [{ id: 1, label: "A", text: null }, { id: 2, label: "B", text: null }, { id: 3, label: "C", text: null }],
  selected_choice_id: result === "skipped" ? null : result === "correct" ? 2 : 1, correct_choice_id: 2, result, points: 1,
  explanation_text: "", explanation_image_url: null, difficulty: "medium", ...over,
});

test("the paper: title, date, level and the big number", () => {
  assert.equal(reportTitle(report()), "Quiz · Quadratics");
  assert.equal(reportTitle(report({ exam_kind: "mock", exam_title: "EST Mock 3" })), "Mock · EST Mock 3");
  assert.equal(reportTitle(report({ exam_title: "Quiz 5" })), "Quiz 5");
  assert.equal(reportDate(report()), "تقرير الامتحان · 16 ديسمبر");
  assert.deepEqual([80, 79, 50, 49].map((p) => reportLevel(p).word), ["متفوق", "ماشي كويس", "ماشي كويس", "محتاج مراجعة"]);
  assert.equal(reportLevel(60).note, "قريب. راجع الغلطات وهتعدّي الـ 80.");
  assert.deepEqual(bigNumber(report()), { num: "60%", of: "" });
  const mock = report({ exam_kind: "mock", scaled_score: 690, correct: 39, total: 50 });
  assert.deepEqual(bigNumber(mock), { num: "690", of: " / 800" });
  assert.equal(scaledBlock(report()), null);
  const block = scaledBlock(mock)!;
  assert.deepEqual([block.formula, block.min, block.max, block.bar], ["39 صح × 10 + 300 = 690", "300", "800", 0.78]);
  assert.equal(shareText(report(), "د. سعاد"), "جبت 60% في «Quadratics» مع د. سعاد");
});

test("facts: time, rank and group average", () => {
  assert.equal(timeUsed(700, 15), "11:40 من 15 دقيقة");
  assert.equal(timeUsed(65, 15), "1:05 من 15 دقيقة");
  assert.deepEqual(reportFacts(report(), "student"), [
    { name: "وقتك", value: "11:40 من 15 دقيقة" }, { name: "ترتيبك في الجروب", value: "4 من 6" }, { name: "متوسط الجروب", value: "72%" },
  ]);
  assert.deepEqual(reportFacts(report(), "admin").map((f) => f.name), ["الوقت", "الترتيب في الجروب", "متوسط الجروب"]);
  // Alone in the group, or no group, or no time: nothing to show for it.
  assert.deepEqual(reportFacts(report({ group_size: 1, group_rank: 1 }), "student").map((f) => f.name), ["وقتك"]);
  assert.deepEqual(reportFacts(report({ group_size: null, group_rank: null, time_used_s: null }), "student"), []);
  assert.deepEqual(reportFacts(report({ group_size: null, time_used_s: 0 }), "student"), []);
});

test("notes, right and wrong, difficulty and topics", () => {
  assert.deepEqual(reportNotes(report()), [
    { title: "أقوى جزء", text: "3 من 3", name: "Factoring", fill: "#7BE3B0" },
    { title: "محتاج مراجعة", text: "0 من 3", name: "Word problems", fill: "#FF9384" },
    { title: "أسئلة متسابة", text: "1، جاوب حتى لو مش متأكد", fill: "#FFC861" },
  ]);
  // One perfect lesson and nothing skipped: no «محتاج مراجعة».
  assert.deepEqual(reportNotes(report({ lessons: [lesson("Ratios", 2, 2)], skipped: 0 })).map((n) => n.title), ["أقوى جزء", "ولا سؤال متساب"]);
  // Nothing right anywhere: no «أقوى جزء».
  assert.deepEqual(reportNotes(report({ lessons: [lesson("A", 0, 2), lesson("B", 0, 1)] })).map((n) => n.title), ["محتاج مراجعة", "أسئلة متسابة"]);
  // Foundation rule 1.3.5: a best lesson under 50% (1 of 3) is not «أقوى جزء».
  assert.deepEqual(reportNotes(report({ lessons: [lesson("A", 1, 3), lesson("B", 0, 1)] })).map((n) => n.title), ["محتاج مراجعة", "أسئلة متسابة"]);

  assert.deepEqual(resultParts(report()).map((p) => [p.name, p.count]), [["صح", 6], ["غلط", 3], ["من غير إجابة", 1]]);
  assert.equal(resultBarLabel(report()), "6 صح، 3 غلط، 1 من غير إجابة");

  const qs = [question(1, "correct", { difficulty: "easy" }), question(2, "wrong", { difficulty: "hard" }), question(3, "correct", { difficulty: "hard" })];
  assert.deepEqual(byDifficulty(qs).map((s) => [s.name, s.value, s.percent, s.fill]), [["سهل", "1 من 1", 100, "#7BE3B0"], ["صعب", "1 من 2", 50, "#FFC861"]]);
  assert.deepEqual(byTopic(report().lessons).map((s) => [s.name, s.value, s.fill]), [
    ["Factoring", "3 من 3", "#7BE3B0"], ["Vertex form", "1 من 2", "#FFC861"], ["Word problems", "0 من 3", "#FF9384"],
  ]);
});

test("each question's line", () => {
  assert.deepEqual(questionRow(question(1, "correct", { difficulty: "easy" })), { sub: "سؤال سهل", answer: "إجابتك B", word: "صح", fill: "#7BE3B0", explain: false });
  const wrong = questionRow(question(2, "wrong", { difficulty: "hard" }));
  assert.deepEqual([wrong.sub, wrong.answer, wrong.word, wrong.explain], ["سؤال صعب", "إجابتك A · الصح B", "غلط", true]);
  const skipped = questionRow(question(3, "skipped", { difficulty: undefined }));
  assert.deepEqual([skipped.sub, skipped.answer, skipped.word, skipped.explain], ["سؤال متوسط", "الصح B", "متساب", true]);
});
