import { test } from "node:test";
import assert from "node:assert/strict";
import { adminPaper, byStage, examsCount, solvedLabel } from "../src/lib/admin-exams.ts";
import type { AdminExamRow } from "../src/lib/types.ts";

const row = (over: Partial<AdminExamRow>): AdminExamRow => ({
  id: 1, title: "Quiz 1", kind: "basic", course_title: "EST Math — Basics", track: "est", stage: "basics", duration_minutes: 30,
  group_name: null, state: "available", question_count: 10, total_points: 10, attempts_count: 5, average_score: 71.6, locked_count: 0,
  starts_at: null, ends_at: "2026-12-24T19:00:00Z", ...over,
});

test("an admin paper: state, facts, deadline and button", () => {
  const open = adminPaper(row({ group_name: "EST بيزكس · السبت" }));
  assert.deepEqual([open.kind, open.state, open.meta, open.when, open.cta, open.action, open.href], [
    "quiz", "مفتوح دلوقتي · EST بيزكس · السبت", "10 أسئلة · 30 دقيقة · 5 حلّوه · متوسط 72%", "لحد الخميس 24 ديسمبر، 9:00 م", "افتحي الامتحان", "go", "/admin/exams/1",
  ]);
  const draft = adminPaper(row({ state: "draft", attempts_count: 0, average_score: null, kind: "mock" }));
  assert.deepEqual([draft.kind, draft.meta, draft.when, draft.cta, draft.action], ["mock", "10 أسئلة · 30 دقيقة", "مش منشور، الطلبة مش شايفينه", "كمّلي الامتحان", "quiet"]);
  const ended = adminPaper(row({ state: "ended", ends_at: "2026-12-21T19:00:00Z", locked_count: 2 }));
  assert.deepEqual([ended.when, ended.action, ended.meta.endsWith("2 محاولات مقفولة")], ["قفل الاثنين 21 ديسمبر، 9:00 م", "done", true]);
  assert.ok(adminPaper(row({ locked_count: 1 })).meta.endsWith("محاولة مقفولة"));
  assert.ok(adminPaper(row({ state: "draft", question_count: 0 })).meta.startsWith("لسه مفيش أسئلة"));
  assert.deepEqual([1, 2, 5, 12].map(examsCount), ["امتحان واحد", "امتحانين", "5 امتحانات", "12 امتحان"]);
  assert.deepEqual([0, 1, 2, 7].map(solvedLabel), ["لسه محدش حلّه", "طالب واحد حلّه", "طالبين حلّوه", "7 حلّوه"]);
});

test("papers by stage, in course order", () => {
  const shelves = byStage([
    row({ id: 1, track: "sat", stage: "basics" }), row({ id: 2, track: null, stage: null }), row({ id: 3, stage: "advanced" }), row({ id: 4 }), row({ id: 5 }),
  ]);
  assert.deepEqual(shelves.map((s) => [s.title, s.items.map((r) => r.id)]), [
    ["EST · بيزكس", [4, 5]], ["EST · أدفانسد", [3]], ["SAT · بيزكس", [1]], ["من غير مرحلة", [2]],
  ]);
});
