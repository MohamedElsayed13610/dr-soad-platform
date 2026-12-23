import { test } from "node:test";
import assert from "node:assert/strict";

import { groupPair, lessonPair, OBJECT_PAIRS, pairBackground, pairBar, pairVars } from "../src/lib/object-palette.ts";
import { contrastRatio } from "../src/lib/themes.ts";

const LIGHT_PAGE = "#F6F1E8";
const DARK_PAGE = "#150A1B";
const DARK_SURFACE = "#24132F";

test("eight fixed pairs, white text readable on both colours (≥ 4.5:1)", () => {
  assert.equal(OBJECT_PAIRS.length, 8);
  for (const p of OBJECT_PAIRS) {
    assert.ok(contrastRatio("#FFFFFF", p.front) >= 4.5, `white on ${p.front}`);
    assert.ok(contrastRatio("#FFFFFF", p.deep) >= 4.5, `white on ${p.deep}`);
  }
});

test("each pair's marks read on both pages: front on the light page ≥ 3:1, its dark ink ≥ 4.5:1", () => {
  for (const p of OBJECT_PAIRS) {
    assert.ok(contrastRatio(p.front, LIGHT_PAGE) >= 3, `${p.front} on the light page`);
    assert.ok(contrastRatio(p.inkDark, DARK_PAGE) >= 4.5, `${p.inkDark} on the dark page`);
    assert.ok(contrastRatio(p.inkDark, DARK_SURFACE) >= 4.5, `${p.inkDark} on a dark panel`);
  }
});

test("groups take the pair of their colour key, wrapping; no key is the first pair", () => {
  assert.equal(groupPair(0).front, "#0C8060");
  assert.equal(groupPair(3).front, "#0A7C92");
  assert.equal(groupPair(4).front, "#C2510A");
  assert.equal(groupPair(8), groupPair(0));
  assert.equal(groupPair(-1), groupPair(7));
  assert.equal(groupPair(null), groupPair(0));
  assert.equal(groupPair(undefined), groupPair(0));
});

test("lessons keep design v2 Lessons' order: orange 4th, teal 5th, then round again", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => lessonPair(n).front), [
    "#0C8060", "#2A52D9", "#B02A7E", "#C2510A", "#0A7C92", "#6A41D4", "#C22D4B", "#2F7A2A",
  ]);
  assert.equal(lessonPair(9), lessonPair(1));
});

test("the blend, the bar and the CSS variables", () => {
  const p = groupPair(1);
  assert.equal(pairBackground(p), "radial-gradient(ellipse at 4% 125%, #3A1D9A 0%, #3A1D9A 34%, transparent 82%), #2A52D9");
  assert.equal(pairBar(p), "linear-gradient(90deg, #3A1D9A, #2A52D9 75%)");
  assert.deepEqual(Object.keys(pairVars(p)).sort(), ["--obj-bg", "--obj-deep", "--obj-front", "--obj-ink-dark"]);
});
