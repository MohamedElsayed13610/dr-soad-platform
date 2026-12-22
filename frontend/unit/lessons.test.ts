import assert from "node:assert/strict";
import { test } from "node:test";
import { courseOutline, lessonMeta, remainingLabel } from "../src/lib/lessons.ts";

const lesson = (id: number, title: string, minutes: number, completed: boolean) => ({
  id, title, duration_minutes: minutes, completed, is_preview: false, has_recording: true, materials_count: 0,
});

test("outline numbers lessons across sections and marks done / watching", () => {
  const o = courseOutline([
    { id: 1, title: "Equations", lessons: [lesson(10, "Linear", 40, true), lesson(11, "Isolations", 35, true)] },
    { id: 2, title: "Functions", lessons: [lesson(12, "Intro", 45, false), lesson(13, "Graphs", 50, false)] },
  ], 12);
  assert.deepEqual(o.sections.map((s) => `${s.title} ${s.done}/${s.total}`), ["Equations 2/2", "Functions 0/2"]);
  assert.deepEqual(o.sections[1]?.items.map((i) => [i.n, i.state]), [[3, "current"], [4, "todo"]]);
  assert.deepEqual(o.current, { section: "Functions", n: 3 });
  assert.equal(o.percent, 50);
  assert.equal(o.remainingMinutes, 95);
  assert.equal(lessonMeta(o.sections[1]!.items[0]!), "45 دقيقة · بتتفرج عليه");
  assert.equal(lessonMeta({ minutes: 0, state: "todo" }), "");
});

test("remaining time in Egyptian Arabic", () => {
  assert.equal(remainingLabel(0), "خلّصت كل الدروس");
  assert.equal(remainingLabel(45), "فاضل حوالي 45 دقيقة");
  assert.equal(remainingLabel(70), "فاضل حوالي ساعة");
  assert.equal(remainingLabel(95), "فاضل حوالي ساعة ونص");
  assert.equal(remainingLabel(125), "فاضل حوالي ساعتين");
  assert.equal(remainingLabel(300), "فاضل حوالي 5 ساعات");
});
