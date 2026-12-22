import assert from "node:assert/strict";
import { test } from "node:test";
import { historyLine, POINT_FIELDS, pointFieldError, pointsText, weekExample } from "../src/lib/points.ts";
import type { PointEvent } from "../src/lib/types.ts";

test("points are written with a sign, deductions with a real minus", () => {
  assert.equal(pointsText(20), "+20");
  assert.equal(pointsText(1250), "+1,250");
  assert.equal(pointsText(-10), "\u221210");
  assert.equal(pointsText(0), "0");
});

test("a history line keeps the server's label and the source name", () => {
  const event: PointEvent = { id: 1, kind: "exam_first_attempt", label: "حليت الكويز", title: " Quadratics Quiz ", points: 37, created_at: "2026-12-21T22:30:00Z" };
  const line = historyLine(event);
  assert.equal(line.what, "حليت الكويز");
  assert.equal(line.from, "Quadratics Quiz");
  assert.equal(line.points, "+37");
  assert.equal(line.up, true);
  assert.match(line.when, /^22 /); // Cairo is UTC+2: 22:30 on the 21st is the 22nd there
  assert.equal(historyLine({ ...event, kind: "manual_adjust", title: null, points: -10 }).from, null);
  assert.equal(historyLine({ ...event, points: -10 }).up, false);
});

test("the settings fields check whole numbers in their range", () => {
  const byKey = Object.fromEntries(POINT_FIELDS.map((f) => [f.key, f]));
  assert.equal(POINT_FIELDS.length, 6);
  assert.equal(pointFieldError(byKey.points_live_on_time, "20"), null);
  assert.equal(pointFieldError(byKey.points_live_on_time, "0"), null);
  assert.equal(pointFieldError(byKey.points_live_on_time, "-1"), "من 0 لحد 1,000");
  assert.equal(pointFieldError(byKey.points_live_on_time, "1001"), "من 0 لحد 1,000");
  assert.equal(pointFieldError(byKey.points_live_on_time, "2.5"), "اكتبي رقم صحيح");
  assert.equal(pointFieldError(byKey.points_live_on_time, ""), "اكتبي رقم صحيح");
  assert.equal(pointFieldError(byKey.points_live_absent, "-5"), null);
  assert.equal(pointFieldError(byKey.points_live_absent, "5"), "من -1000 لحد 0");
});

test("the week example adds the default values up", () => {
  const values = { points_live_on_time: 20, points_live_late: 10, points_live_absent: 0, points_lesson_watch: 20, points_quiz_max: 50, points_mock_max: 100 };
  assert.equal(weekExample(values), "مثال: حصتين في ميعادهم + 3 دروس + كويز بـ 80% = 140 نقطة");
});
