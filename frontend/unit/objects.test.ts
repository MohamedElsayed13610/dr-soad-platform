import { test } from "node:test";
import assert from "node:assert/strict";

import { groupPair } from "../src/lib/object-palette.ts";
import { BOX_TABS_MAX, boxTabs, examKindColor, paperActionClass, percentLabel, scoreFill, textDir } from "../src/lib/objects.ts";
import { contrastRatio } from "../src/lib/themes.ts";

test("score chips: green ≥ 80, amber 50–79, red < 50, grey before any score; dark ink reads on all", () => {
  assert.deepEqual([100, 80, 79.9, 50, 49, 0].map(scoreFill), ["#7BE3B0", "#7BE3B0", "#FFC861", "#FFC861", "#FF9384", "#FF9384"]);
  assert.equal(scoreFill(null), "#E4DCEB");
  assert.equal(scoreFill(undefined), "#E4DCEB");
  for (const fill of ["#7BE3B0", "#FFC861", "#FF9384", "#E4DCEB"]) assert.ok(contrastRatio("#210A28", fill) >= 4.5, fill);
  assert.deepEqual([percentLabel(71.6), percentLabel(0), percentLabel(null)], ["72%", "0%", "—"]);
});

test("a box shows one folder tab per member, at most eight, alternating the front and a lighter front", () => {
  const pair = groupPair(1);
  assert.equal(boxTabs(0, pair).length, 0);
  assert.equal(boxTabs(3, pair).length, 3);
  assert.equal(boxTabs(40, pair).length, BOX_TABS_MAX);
  assert.equal(BOX_TABS_MAX, 8);
  const [a, b] = boxTabs(2, pair);
  assert.equal(a?.background, "#2A52D9");
  assert.equal(b?.background, "color-mix(in srgb, #2A52D9 68%, #FFFFFF)");
  assert.deepEqual(boxTabs(8, pair).map((t) => t.height), [50, 40, 56, 44, 36, 52, 42, 48]);
  assert.equal(boxTabs(-2, pair).length, 0);
});

test("exam papers: Quiz teal, Mock magenta; the button by state", () => {
  assert.equal(examKindColor("quiz"), "#0A7C92");
  assert.equal(examKindColor("mock"), "#B02A7E");
  assert.match(paperActionClass("go"), /bg-accent/);
  assert.match(paperActionClass("done"), /bg-obj-paper-ink/);
  assert.match(paperActionClass("quiet"), /bg-transparent/);
});

test("a mixed name reads right to left as soon as it has an Arabic letter", () => {
  assert.equal(textDir("EST بيزكس · السبت"), "rtl");
  assert.equal(textDir("EST يناير 2025"), "rtl");
  assert.equal(textDir("Quiz · Functions"), "ltr");
  assert.equal(textDir("SAT Saturday Group"), "ltr");
});
