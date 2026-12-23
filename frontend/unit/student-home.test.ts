// Student home helpers (P1): hero title per stage, Arabic number agreement, board rows, stickers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCESS_BLOCKED, blockedAsk, heroTitle, lessonsLeftText, nextExamWords, visibleRows } from "../src/lib/student-home.ts";
import { medalFor, scoreTone, stickerLook, trendText } from "../src/lib/stickers.ts";

const card = (over: Record<string, unknown> = {}) =>
  ({ group_name: "G", stage: "basics", track: "est", course_id: 1, course_title: "EST I", exams_done: 0, exams_total: 0, points: 0, rank: 1, of: 1, next_sticker: null, stickers: [], board: [], ...over }) as never;
const course = (lessons: number, done: number) => ({ id: 1, lesson_count: lessons, completed_count: done }) as never;

test("lessons left agree with the number", () => {
  assert.equal(lessonsLeftText(0), "خلصت كل الدروس");
  assert.equal(lessonsLeftText(1), "فاضلك درس واحد");
  assert.equal(lessonsLeftText(2), "فاضلك درسين");
  assert.equal(lessonsLeftText(3), "فاضلك 3 دروس");
  assert.equal(lessonsLeftText(11), "فاضلك 11 درس");
});

test("hero title follows the current stage (design Student-Home)", () => {
  assert.equal(heroTitle(card(), course(17, 14)), "إنت في البيزكس · فاضلك 3 دروس");
  assert.equal(heroTitle(card({ stage: "advanced", exams_done: 3, exams_total: 8 }), undefined), "إنت في الأدفانسد · حلّيت 3 موك من 8");
  assert.equal(heroTitle(card({ stage: "advanced" }), undefined), "إنت في الأدفانسد");
  assert.equal(heroTitle(card({ stage: null, group_name: "SAT" }), undefined), "إنت في جروب SAT");
  assert.equal(heroTitle(null, undefined), "مستنيين نضيفك لجروب");
});

test("the next-exam card names the exam's kind, not the student's stage", () => {
  assert.deepEqual(nextExamWords("basic", "advanced"), { kicker: "الكويز الجاي", cta: "ابدأ الكويز" });
  assert.deepEqual(nextExamWords("mock", "basics"), { kicker: "الموك الجاي", cta: "ادخل الموك" });
  assert.equal(nextExamWords(undefined, "advanced").kicker, "الموك الجاي");
  assert.equal(nextExamWords(undefined, null).kicker, "الامتحان الجاي");
});

test("board shows the top 8, or the top 7 plus a gap and my row", () => {
  const rows = (n: number, me: number) => Array.from({ length: n }, (_, i) => ({ rank: i + 1, full_name: `S${i}`, points: 100 - i, trend: 0, is_me: i === me }));
  assert.equal(visibleRows(rows(5, 4)).length, 5);
  assert.deepEqual(visibleRows(rows(20, 2)).map((r) => (r === "gap" ? "gap" : r.rank)), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(visibleRows(rows(20, 15)).map((r) => (r === "gap" ? "gap" : r.rank)), [1, 2, 3, 4, 5, 6, 7, "gap", 16]);
});

test("trend, medals, sticker looks and score tones", () => {
  assert.deepEqual([trendText(2), trendText(-1), trendText(0), trendText(null)], ["↑ 2", "↓ 1", "—", "جديد"]);
  assert.equal(medalFor(1)?.bg, "#f2c46b");
  assert.equal(medalFor(4), null);
  assert.equal(stickerLook(4).bg, "#3a1240");
  assert.equal(stickerLook(7).bg, stickerLook(2).bg);
  assert.deepEqual([scoreTone(80), scoreTone(79), scoreTone(50), scoreTone(49)], ["success", "warning", "warning", "danger"]);
});

test("a closed home says why in her words, with a ready WhatsApp ask (R6)", () => {
  assert.equal(ACCESS_BLOCKED.subscription_expired.text, "اشتراكك خلص. كلّم د. سعاد تجدّده وترجع لدروسك.");
  const link = blockedAsk("subscription_expired", "يحيى سامح", "DS-000022", "https://wa.me/201000000000");
  assert.equal(new URL(link!).searchParams.get("text"), "أهلاً يا دكتورة، أنا يحيى (DS-000022). اشتراكي خلص وعايز أجدده.");
  assert.equal(blockedAsk("subscription_pending", "يحيى", null, null), null);
});
