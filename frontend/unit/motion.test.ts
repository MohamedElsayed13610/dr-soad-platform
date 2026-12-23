import { test } from "node:test";
import assert from "node:assert/strict";
import { pageRises, pillFrom } from "../src/lib/motion.ts";

test("pages rise in, except the full-screen exam runner (R5.4)", () => {
  assert.equal(pageRises("/dashboard"), true);
  assert.equal(pageRises("/admin/groups/4"), true);
  assert.equal(pageRises("/exams"), true);
  assert.equal(pageRises("/exams/attempt/12"), false);
});

test("the nav highlight starts where the old one was (FLIP)", () => {
  const a = { x: 0, y: 100, w: 76, h: 60 };
  const b = { x: 0, y: 160, w: 76, h: 60 };
  assert.equal(pillFrom(a, b), "translate(0px, -60px) scale(1, 1)");
  assert.equal(pillFrom({ x: 10, y: 0, w: 50, h: 30 }, { x: 110, y: 0, w: 100, h: 30 }), "translate(-100px, 0px) scale(0.5, 1)");
  // Same box, or a hidden one (zero size): no animation.
  assert.equal(pillFrom(a, { ...a }), null);
  assert.equal(pillFrom({ x: 0, y: 0, w: 0, h: 0 }, b), null);
});

test("cards and heroes share one name per object", async () => {
  const { morphName, morphCard, morphHero } = await import("../src/lib/motion.ts");
  assert.equal(morphName("lesson", 7), "lesson-7");
  // Stable callbacks, so React doesn't re-run the ref on every render.
  assert.equal(morphCard("lesson-7"), morphCard("lesson-7"));
  assert.equal(morphHero("lesson-7"), morphHero("lesson-7"));
  assert.notEqual(morphHero("lesson-7"), morphHero("lesson-8"));
});
