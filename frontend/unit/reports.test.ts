import assert from "node:assert/strict";
import { test } from "node:test";
import { cairoMonth, dayMonth, monthLabel, monthOptions, reportQuery } from "../src/lib/reports.ts";

test("months in Cairo", () => {
  assert.equal(cairoMonth(Date.parse("2026-11-30T22:30:00Z")), "2026-12"); // already 1 Dec in Cairo
  assert.equal(monthLabel("2026-11"), "نوفمبر 2026");
  const options = monthOptions(Date.parse("2026-02-10T10:00:00Z"));
  assert.equal(options.length, 12);
  assert.deepEqual(options.slice(0, 3).map((o) => o.value), ["2026-02", "2026-01", "2025-12"]);
  assert.equal(dayMonth("2026-11-04T15:00:00Z"), "4/11");
});

test("report query skips empty values", () => {
  assert.equal(reportQuery({ kind: "exam", exam_id: 7, group_id: null, month: "" }), "?kind=exam&exam_id=7");
  assert.equal(reportQuery({}), "");
});

test("monthly report numbers", async () => {
  const { averageLabel, averageText, previousMonth } = await import("../src/lib/reports.ts");
  assert.equal(averageText({ average: 81, average_kind: "percent" }), "81%");
  assert.equal(averageText({ average: 690, average_kind: "scaled" }), "690");
  assert.equal(averageText({ average: null, average_kind: "percent" }), "—");
  assert.equal(averageLabel({ average_kind: "scaled" }), "متوسط الموك");
  assert.equal(previousMonth(Date.parse("2026-01-10T10:00:00Z")), "2025-12");
});
