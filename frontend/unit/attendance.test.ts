import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultSession, minutesLate, phaseOf, pillLabel, pillSessions, sessionLine } from "../src/lib/attendance.ts";

const now = Date.parse("2026-12-12T15:20:00Z"); // Saturday 12 Dec, 17:20 Cairo
const s = (id: number, starts: string, minutes = 90) => ({
  id, starts_at: starts, ends_at: new Date(Date.parse(starts) + minutes * 60_000).toISOString(), audience_count: 12, group_id: 3,
});

test("phase, pill labels and the session line", () => {
  const live = s(1, "2026-12-12T15:00:00Z");
  assert.equal(phaseOf(live, now), "live");
  assert.equal(phaseOf(s(2, "2026-12-13T15:00:00Z"), now), "upcoming");
  assert.equal(phaseOf(s(3, "2026-12-09T15:00:00Z"), now), "ended");
  assert.equal(pillLabel(live.starts_at, new Date(now)), "النهارده · السبت");
  assert.equal(pillLabel("2026-12-09T15:00:00Z", new Date(now)), "الأربعاء 9 ديسمبر");
  assert.equal(sessionLine(live, now), "بدأت 5:00 م · مدتها 90 دقيقة · 12 طالب في الجروب");
  assert.equal(sessionLine({ ...s(4, "2026-12-09T15:00:00Z", 60), group_id: null }, now), "كانت 5:00 م · مدتها 60 دقيقة · 12 طالب في المرحلة");
  assert.match(sessionLine(s(5, "2026-12-13T15:00:00Z"), now), /^بتبدأ الأحد 13 ديسمبر 5:00 م/);
});

test("minutes late", () => {
  assert.equal(minutesLate("2026-12-12T15:22:30Z", "2026-12-12T15:00:00Z"), 22);
  assert.equal(minutesLate("2026-12-12T14:55:00Z", "2026-12-12T15:00:00Z"), null);
  assert.equal(minutesLate(null, "2026-12-12T15:00:00Z"), null);
});

test("default session and the three pills", () => {
  const past1 = s(1, "2026-12-06T15:00:00Z");
  const past2 = s(2, "2026-12-09T15:00:00Z");
  const live = s(3, "2026-12-12T15:00:00Z");
  const next = s(4, "2026-12-16T15:00:00Z");
  const old = s(5, "2026-11-01T15:00:00Z");
  assert.equal(defaultSession([past1, past2, live, next, old], now)?.id, 3);
  assert.equal(defaultSession([past1, past2, next], now)?.id, 2);
  assert.equal(defaultSession([next], now)?.id, 4);
  assert.equal(defaultSession([], now), undefined);
  assert.deepEqual(pillSessions([past1, past2, live, next, old], 3, now).map((x) => x.id), [4, 3, 2]);
  // An older session picked from "كل الحصص" replaces the last pill.
  assert.deepEqual(pillSessions([past1, past2, live, next, old], 5, now).map((x) => x.id), [4, 3, 5]);
});
