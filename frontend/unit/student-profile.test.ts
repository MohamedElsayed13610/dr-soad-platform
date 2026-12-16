// Admin student profile helpers (P1 part 4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { examKind, minutesText, rankText, scoreBars, subscriptionChip } from "../src/lib/student-profile.ts";

test("rank reads like the design", () => {
  assert.equal(rankText(2), "التاني في الجروب");
  assert.equal(rankText(10), "العاشر في الجروب");
  assert.equal(rankText(14), "رقم 14 في الجروب");
});

test("subscription chip", () => {
  assert.deepEqual(subscriptionChip("active", "2027-01-31T21:59:59Z"), { text: "نشط لحد 31 يناير", tone: "success" });
  assert.equal(subscriptionChip("active", null).text, "نشط");
  assert.equal(subscriptionChip("expired", "2026-01-01T00:00:00Z").tone, "danger");
  assert.equal(subscriptionChip("pending", null).text, "قيد المراجعة");
});

test("score bars: one stage, last ten, oldest first", () => {
  const exam = (i: number, stage: "basics" | "advanced", pct: number) =>
    ({ attempt_id: i, exam_title: `E${i}`, course_title: "C", stage, score_points: 0, total_points: 0, percentage: pct, passed: true, submitted_at: null });
  const newestFirst = [exam(13, "advanced", 92), ...Array.from({ length: 12 }, (_, k) => exam(12 - k, "basics", 40 + k * 5))];
  const bars = scoreBars(newestFirst, "basics");
  assert.equal(bars.length, 10);
  assert.deepEqual(bars.map((b) => b.title), ["E3", "E4", "E5", "E6", "E7", "E8", "E9", "E10", "E11", "E12"]);
  assert.deepEqual([bars[0]!.label, bars[9]!.label], ["ك1", "ك10"]);
  assert.deepEqual(scoreBars(newestFirst, "advanced").map((b) => [b.label, b.tone]), [["موك 1", "success"]]);
});

test("small wording helpers", () => {
  assert.deepEqual([examKind("basics"), examKind("advanced"), examKind(null)], ["كويز · بيزكس", "موك · أدفانسد", null]);
  assert.deepEqual([1, 2, 6, 15].map(minutesText), ["دقيقة واحدة", "دقيقتين", "6 دقايق", "15 دقيقة"]);
});
