import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../next.config.ts";

// SPEC §16 D1 / brief R1: old course links land on the lessons pages.
test("course routes redirect to lessons", async () => {
  const rules = await nextConfig.redirects!();
  const to = (source: string) => rules.find((r) => r.source === source)?.destination;
  assert.equal(to("/courses"), "/lessons");
  assert.equal(to("/courses/:id"), "/lessons");
  assert.equal(to("/courses/:id/lessons/:lessonId"), "/lessons/:lessonId");
  assert.equal(to("/admin/courses"), "/admin/lessons");
  assert.equal(to("/admin/courses/:path*"), "/admin/lessons");
  assert.ok(rules.every((r) => r.permanent === false));
});
