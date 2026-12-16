// cn() must keep a colour class next to the design system's type-scale classes (P1 preview bug:
// size="lg" buttons lost text-primary-fg because `text-body-lg` looked like a colour).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cn, TYPE_SCALE } from "../src/lib/utils.ts";

test("type-scale classes don't swallow text colours", () => {
  for (const size of TYPE_SCALE) {
    const out = cn("text-primary-fg", `text-${size}`).split(" ");
    assert.ok(out.includes("text-primary-fg"), size);
    assert.ok(out.includes(`text-${size}`), size);
  }
});

test("a later size or colour still replaces an earlier one", () => {
  assert.equal(cn("text-label", "text-body-lg"), "text-body-lg");
  assert.equal(cn("text-sm", "text-h3"), "text-h3");
  assert.equal(cn("text-primary-fg", "text-accent"), "text-accent");
});
