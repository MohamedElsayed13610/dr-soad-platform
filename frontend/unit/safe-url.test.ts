// Stored links are only followed when they are http(s) (SECURITY.md B5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeHref } from "../src/lib/safe-url.ts";

test("http(s) links pass through", () => {
  assert.equal(safeHref("https://zoom.us/j/123?pwd=x"), "https://zoom.us/j/123?pwd=x");
  assert.equal(safeHref(" http://example.com/a "), "http://example.com/a");
});

test("script, data and broken links are dropped", () => {
  assert.equal(safeHref("javascript:alert(1)"), undefined);
  assert.equal(safeHref("JaVaScRiPt:alert(1)"), undefined);
  assert.equal(safeHref("data:text/html,<script>alert(1)</script>"), undefined);
  assert.equal(safeHref("/relative/path"), undefined);
  assert.equal(safeHref(""), undefined);
  assert.equal(safeHref(null), undefined);
});
