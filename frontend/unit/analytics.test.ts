import assert from "node:assert/strict";
import { test } from "node:test";
import { absentText, chartDomain, chartTicks, kpis, labelSide, lineYAt, nextMockText, sideNote, topAndLow, trendNote, weekBars } from "../src/lib/analytics.ts";
import type { AnalyticsOut } from "../src/lib/types.ts";

const base: AnalyticsOut = {
  stage: "basics", current_stage: "basics", track: "est", stages: ["basics"],
  attendance: { rate: 92, total: 12, absent: 1, late: 2 },
  points: { group_name: "G", points: 1240, rank: 4, of: 20 },
  trend: [], lessons: [], weeks: [],
  basics: { quizzes_total: 17, quizzes_done: 14, avg_points: 39.2, avg_total: 50, avg_percentage: 78, lessons_total: 17, lessons_done: 14, sections: [] },
  advanced: null,
};

test("basics KPIs read like the design", () => {
  const k = kpis(base);
  assert.deepEqual(k.map((x) => [x.label, x.value, x.unit ?? "", x.note]), [
    ["متوسط الكويزات", "39", " / 50", "78% في المتوسط"],
    ["كويزات اتحلت", "14", "", "من 17 كويز في البيزكس"],
    ["دروس خلصتها", "14", " / 17", "فاضل 3 دروس"],
    ["الحضور", "92", "%", "غبت حصة واحدة"],
    ["نقطك", "1,240", "", "الترتيب 4 في الجروب"],
  ]);
  const empty = kpis({ ...base, attendance: { rate: null, total: 0, absent: 0, late: 0 }, points: null, basics: { ...base.basics!, avg_points: null, avg_total: null, avg_percentage: null } });
  assert.deepEqual(empty.map((x) => x.value), ["—", "14", "14", "—", "—"]);
  // Foundation rule 1.3.14: «3 / 8» never sits beside «40%» (quizzes out of different totals).
  const uneven = kpis({ ...base, basics: { ...base.basics!, avg_points: 3.4, avg_total: 8, avg_percentage: 40 } })[0]!;
  assert.deepEqual([uneven.value, uneven.unit, uneven.note], ["3", " / 8", "38% في المتوسط"]);
});

test("advanced KPIs, next mock and side note", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  const adv: AnalyticsOut = {
    ...base, stage: "advanced", current_stage: "advanced", basics: null,
    trend: [620, 690, 760].map((value, i) => ({ exam_id: i, attempt_id: i, title: `M${i}`, value, submitted_at: "2026-12-01T00:00:00Z" })),
    advanced: { mocks_total: 8, mocks_done: 3, avg_scaled: 690, best_scaled: 760, best_title: "Dec EST Camp Mock", next_mock_at: "2026-12-26T15:00:00Z", scaled_max: 800, mocks: [] },
    attendance: { rate: 100, total: 9, absent: 0, late: 0 },
  };
  const k = kpis(adv, now);
  assert.deepEqual(k.map((x) => [x.value, x.unit ?? "", x.note]), [
    ["690", " / 800", "من 3 موك"], ["760", "", "Dec EST Camp Mock"], ["3", " / 8", "الجاي السبت"], ["100", "%", "مغبتش ولا مرة"], ["1,240", "", "الترتيب 4 في الجروب"],
  ]);
  assert.equal(trendNote(adv)?.text, "↑ 140 نقطة من أول موك");
  assert.equal(sideNote(adv), "زوّدت 140 نقطة من أول موك");
  assert.match(nextMockText("2027-01-20T15:00:00Z", now), /^الجاي \S+ يناير$/);
  assert.equal(nextMockText(null, now), "");
});

test("trend note for quizzes and the finished stage note", () => {
  const t = (values: number[]) => values.map((value, i) => ({ exam_id: i, attempt_id: i, title: "q", value, submitted_at: "" }));
  assert.equal(trendNote({ ...base, trend: t([58, 84]) })?.text, "↑ 26% من أول كويز");
  assert.deepEqual(trendNote({ ...base, trend: t([80, 70]) }), { text: "↓ 10% من أول كويز", up: false });
  assert.equal(trendNote({ ...base, trend: t([80]) }), null);
  assert.equal(sideNote(base), "لما تخلص البيزكس، الدكتورة بتنقلك لجروب أدفانسد");
  // Foundation rule 1.3.6: «خلصت البيزكس» only once every Basics lesson is watched (here 14 of 17).
  assert.doesNotMatch(sideNote({ ...base, current_stage: "advanced" }), /خلصت البيزكس/);
  const watchedAll = { ...base, current_stage: "advanced" as const, basics: { ...base.basics!, lessons_done: 17 } };
  assert.match(sideNote(watchedAll), /^خلصت البيزكس/);
});

test("absences, top/low lessons, chart range and week bars", () => {
  assert.deepEqual([0, 1, 2, 5, 12].map(absentText), ["مغبتش ولا مرة", "غبت حصة واحدة", "غبت حصتين", "غبت 5 حصص", "غبت 12 حصة"]);
  const lesson = (title: string, percentage: number) => ({ lesson_id: percentage, title, correct: 0, total: 1, percentage });
  const { top, low } = topAndLow([lesson("A", 90), lesson("B", 40), lesson("C", 70), lesson("D", 55), lesson("E", 95)]);
  assert.deepEqual([top.map((l) => l.title), low.map((l) => l.title)], [["E", "A", "C"], ["B", "D"]]);
  assert.deepEqual(topAndLow([lesson("A", 90)]), { top: [lesson("A", 90)], low: [] });
  // Foundation rule 1.3.5: under 50% is never «أقوى», and no lesson is in both lists.
  const weak = topAndLow([lesson("A", 0), lesson("B", 33), lesson("C", 49), lesson("D", 10)]);
  assert.deepEqual(weak.top, []);
  assert.deepEqual(weak.low.map((l) => l.title), ["A", "D"]);
  const mixed = topAndLow([lesson("A", 60), lesson("B", 45), lesson("C", 20)]);
  assert.deepEqual([mixed.top.map((l) => l.title), mixed.low.map((l) => l.title)], [["A"], ["C"]]);
  assert.ok(mixed.top.every((l) => !mixed.low.includes(l)));
  assert.deepEqual(chartDomain("basics", [58, 84], 800), [0, 100]);
  assert.deepEqual(chartDomain("basics", [10], 800), [0, 100]);
  assert.deepEqual(chartDomain("advanced", [620, 760], 800), [600, 800]);
  assert.deepEqual(chartDomain("advanced", [420], 800), [400, 800]);
  assert.deepEqual(chartDomain("advanced", [250], 800), [200, 800]);
  assert.deepEqual(chartDomain("advanced", [10], 800), [0, 800]);
  assert.deepEqual(chartDomain("advanced", [], 800), [600, 800]);
  assert.deepEqual(chartTicks([0, 100]), [0, 25, 50, 75, 100]);
  assert.deepEqual(chartTicks([400, 800]), [400, 500, 600, 700, 800]);
  assert.deepEqual(weekBars([{ week_start: "", answered: 0 }, { week_start: "", answered: 30 }, { week_start: "", answered: 60 }]), [4, 50, 100]);
  assert.deepEqual(weekBars([{ week_start: "", answered: 0 }]), [4]);
});

test("chart lines are read between their points and labels keep off them (R5.5)", () => {
  const line = [{ x: 0, y: 100 }, { x: 100, y: 0 }];
  assert.equal(lineYAt(line, 50), 50);
  assert.equal(lineYAt(line, 0), 100);
  assert.equal(lineYAt(line, 150), null);
  assert.equal(lineYAt([], 10), null);
  // Nothing around: above. A line through the space above: below. No room above: below.
  assert.equal(labelSide(100, [], 0, 200), "above");
  assert.equal(labelSide(100, [85], 0, 200), "below");
  assert.equal(labelSide(100, [85, 115], 0, 200), "above");
  assert.equal(labelSide(10, [], 0, 200), "below");
  assert.equal(labelSide(195, [180], 0, 200), "above");
});
