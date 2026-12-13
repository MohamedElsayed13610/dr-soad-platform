// Unit tests for the pure theme/threshold helpers. Run with `npm run test:unit` (node:test, Node
// strips the TypeScript types itself, so there is no extra test dependency).
import { test } from "node:test";
import assert from "node:assert/strict";
import { contrastRatio, darken, readableOn, resolveTheme, themeCssVars, THEME_PRESETS } from "../src/lib/themes.ts";
import { isBestTopic, lessonLevel } from "../src/lib/thresholds.ts";

test("presets match the spec table (bg / accent / page)", () => {
  const table = Object.fromEntries(THEME_PRESETS.map((p) => [p.key, [p.bg, p.accent, p.page]]));
  assert.deepEqual(table, {
    plum_rose: ["#3A1240", "#E0577A", "#FFF8F5"],
    plum_lime: ["#3A1240", "#D7F171", "#FBFAF4"],
    plum_sky: ["#3A1240", "#9AD8F5", "#F7FBFD"],
    graphite_magenta: ["#1F1A24", "#FF4F9A", "#F7F5F8"],
    mauve_olive: ["#5B3A5E", "#A8C3A0", "#FAF8F3"],
    lilac_milk: ["#2D1846", "#9B7BE0", "#F3EEFB"],
    peach_plum: ["#3A1240", "#FF8F6B", "#FFF0E8"],
  });
});

test("unknown or missing theme falls back to plum_rose", () => {
  assert.equal(resolveTheme(null).key, "plum_rose");
  assert.equal(resolveTheme({ theme_key: "neon" }).key, "plum_rose");
});

test("custom theme needs both colours, else falls back", () => {
  assert.equal(resolveTheme({ theme_key: "custom", custom_primary: "#112233", custom_accent: null }).key, "plum_rose");
  const custom = resolveTheme({ theme_key: "custom", custom_primary: "#112233", custom_accent: "#ffee00" });
  assert.equal(custom.key, "custom");
  assert.equal(custom.bg, "#112233");
  assert.equal(custom.accent, "#FFEE00");
  assert.equal(custom.page, "#FBF8F8");
});

test("text on a custom colour is the more readable of white and deep plum", () => {
  assert.equal(readableOn("#112233"), "#FFFFFF");
  assert.equal(readableOn("#FFEE00"), "#2A0C30");
  assert.ok(contrastRatio("#000000", "#FFFFFF") > 20.9);
});

test("themeCssVars exposes every variable globals.css reads", () => {
  const vars = themeCssVars(resolveTheme({ theme_key: "plum_lime" }));
  assert.deepEqual(Object.keys(vars).sort(), [
    "--n-50", "--theme-accent", "--theme-bg", "--theme-bg-deep", "--theme-on-accent", "--theme-on-bg", "--theme-page", "--theme-soft",
  ]);
  assert.equal(vars["--theme-accent"], "#D7F171");
  assert.equal(vars["--theme-on-accent"], "#2A0C30");
  for (const value of Object.values(vars)) assert.match(value, /^#[0-9A-F]{6}$/i);
});

test("darken mixes toward black", () => {
  assert.equal(darken("#FFFFFF", 0.5), "#808080");
  assert.equal(darken("#3A1240", 0), "#3A1240");
});

test("lesson level thresholds: 80 / 50, best topic 60", () => {
  assert.equal(lessonLevel(80), "mastered");
  assert.equal(lessonLevel(79.9), "needs_work");
  assert.equal(lessonLevel(50), "needs_work");
  assert.equal(lessonLevel(49.9), "needs_improvement");
  assert.equal(isBestTopic(60), true);
  assert.equal(isBestTopic(59.9), false);
});
