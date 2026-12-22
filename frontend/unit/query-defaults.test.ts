// TanStack defaults: no 4xx retries, polling only while a session is live (P-SEC).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ROSTER_POLL_MS, livePollInterval, shouldRetry } from "../src/lib/query-defaults.ts";

test("4xx answers are never retried; network errors and 5xx once", () => {
  for (const status of [400, 401, 403, 404, 409, 422, 429]) assert.equal(shouldRetry(0, { status }), false, String(status));
  assert.equal(shouldRetry(0, { status: 500 }), true);
  assert.equal(shouldRetry(0, new TypeError("Failed to fetch")), true);
  assert.equal(shouldRetry(1, { status: 503 }), false);
});

test("the live roster polls only while its session runs", () => {
  const starts = "2030-01-01T10:00:00Z";
  const ends = "2030-01-01T11:00:00Z";
  assert.equal(livePollInterval(starts, ends, Date.parse("2030-01-01T10:30:00Z")), ROSTER_POLL_MS);
  assert.equal(livePollInterval(starts, ends, Date.parse("2030-01-01T09:50:00Z")), ROSTER_POLL_MS);
  assert.equal(livePollInterval(starts, ends, Date.parse("2030-01-01T12:00:00Z")), false);
  assert.equal(livePollInterval(undefined, ends), false);
});
