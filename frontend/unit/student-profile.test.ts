// Admin student file helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { subscriptionChip } from "../src/lib/student-profile.ts";

test("subscription chip", () => {
  assert.deepEqual(subscriptionChip("active", "2027-01-31T21:59:59Z"), { text: "نشط لحد 31 يناير", tone: "success" });
  assert.equal(subscriptionChip("active", null).text, "نشط");
  assert.equal(subscriptionChip("expired", "2026-01-01T00:00:00Z").tone, "danger");
  assert.equal(subscriptionChip("pending", null).text, "قيد المراجعة");
});
