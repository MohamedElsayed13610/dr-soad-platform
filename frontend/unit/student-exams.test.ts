import { test } from "node:test";
import assert from "node:assert/strict";

import { examTab, examsIn, examsSummary, paperView, parseExamTab, PRACTICE_NOTE, preStartRules, questionsLabel, reopenMessage, unlockMessage } from "../src/lib/student-exams.ts";
import type { StudentExamCard, StudentExamStatus } from "../src/lib/types.ts";

const card = (id: number, status: StudentExamStatus, extra: Partial<StudentExamCard> = {}): StudentExamCard => ({
  id, title: `Quiz ${id}`, kind: "basic", course_title: "EST", group_name: null, status, duration: 15, question_count: 10,
  total_points: 10, passing_score: 50, max_attempts: 1, attempts_used: 0, best_score: null, latest: null,
  open_attempt_status: null, starts_at: null, ends_at: null, ...extra,
});
const latest = (attempt_id: number, submitted_at: string, percentage = 70) =>
  ({ attempt_id, percentage, score_points: 7, total_points: 10, submitted_at, passed: true });
const asker = { name: "يحيى سامح", code: "DS-000022", whatsapp: "https://wa.me/201000000000" };

test("each status lands in one tab (R6, D8)", () => {
  assert.equal(examTab(card(1, "upcoming")), "now");
  assert.equal(examTab(card(1, "available")), "now");
  assert.equal(examTab(card(1, "in_progress")), "now");
  assert.equal(examTab(card(1, "expired")), "late");
  assert.equal(examTab(card(1, "expired", { latest: latest(9, "2026-12-16T10:00:00Z") })), "done");
  assert.equal(examTab(card(1, "submitted", { latest: latest(9, "2026-12-16T10:00:00Z") })), "done");
  assert.equal(examTab(card(1, "completed", { latest: latest(9, "2026-12-16T10:00:00Z") })), "done");
  assert.deepEqual(["late", "done", "now", "x", null].map(parseExamTab), ["late", "done", "now", "now", "now"]);
});

test("papers are ordered by what she needs first", () => {
  const exams = [
    card(1, "upcoming", { starts_at: "2026-12-26T15:00:00Z" }),
    card(2, "available", { ends_at: "2026-12-30T19:00:00Z" }),
    card(3, "in_progress"),
    card(4, "available", { ends_at: "2026-12-24T19:00:00Z" }),
    card(5, "expired", { ends_at: "2026-12-20T19:00:00Z" }),
    card(6, "expired", { ends_at: "2026-12-21T19:00:00Z" }),
    card(7, "completed", { latest: latest(70, "2026-12-10T10:00:00Z") }),
    card(8, "submitted", { latest: latest(80, "2026-12-16T10:00:00Z") }),
  ];
  assert.deepEqual(examsIn("now", exams).map((e) => e.id), [3, 4, 2, 1]);
  assert.deepEqual(examsIn("late", exams).map((e) => e.id), [6, 5]);
  assert.deepEqual(examsIn("done", exams).map((e) => e.id), [8, 7]);
  assert.equal(examsSummary(exams), "عندك 3 امتحان مفتوح و2 متأخر");
  assert.equal(examsSummary([card(1, "upcoming")]), "مفيش امتحان مستنيك دلوقتي");
  assert.equal(examsSummary([card(1, "available"), card(2, "upcoming")]), "عندك 1 امتحان مفتوح");
  assert.equal(examsSummary([card(1, "expired"), card(2, "expired")]), "عندك 2 امتحان متأخر");
});

test("the paper's words, button and link (design v2 Exams)", () => {
  assert.deepEqual([1, 2, 10, 50].map(questionsLabel), ["سؤال واحد", "2 سؤال", "10 أسئلة", "50 سؤال"]);

  const open = paperView(card(4, "available", { ends_at: "2026-12-24T19:00:00Z" }), asker);
  assert.deepEqual([open.state, open.when, open.cta, open.action, open.href, open.kind, open.meta],
    ["مفتوح", "لحد الخميس 24 ديسمبر، 9:00 م", "ابدأ الامتحان", "go", "/exams/4", "quiz", "10 أسئلة · 15 دقيقة"]);
  const started = paperView(card(3, "in_progress", { kind: "mock" }), asker);
  assert.deepEqual([started.state, started.cta, started.kind], ["بدأته", "كمّل الامتحان", "mock"]);
  // Opened again by the admin after it closed: not started yet, so no running clock.
  const again = paperView(card(6, "in_progress", { open_attempt_status: "granted", ends_at: "2026-12-21T19:00:00Z" }), asker);
  assert.deepEqual([again.state, again.when, again.cta, again.action, again.late], ["اتفتحلك تاني", "د. سعاد فتحتهولك تاني", "ابدأ الامتحان", "go", false]);
  assert.equal(preStartRules(card(6, "in_progress", { open_attempt_status: "granted" }))[0], "10 أسئلة في 15 دقيقة، والوقت بيعدّ من أول ما تبدأ.");
  const soon = paperView(card(1, "upcoming", { starts_at: "2026-12-26T15:00:00Z" }), asker);
  assert.deepEqual([soon.when, soon.cta, soon.action, soon.href], ["هيفتح السبت 26 ديسمبر، 5:00 م", "لسه شوية", "quiet", null]);

  const late = paperView(card(5, "expired", { ends_at: "2026-12-21T19:00:00Z" }), asker);
  assert.deepEqual([late.state, late.when, late.cta, late.late, late.external], ["", "قفل الاثنين 21 ديسمبر، 9:00 م", "اطلب من د. سعاد تفتحه", true, true]);
  assert.ok(late.href?.startsWith("https://wa.me/201000000000?text="));
  assert.equal(new URL(late.href!).searchParams.get("text"), reopenMessage("Quiz 5", asker));
  assert.match(reopenMessage("Quiz 5", asker), /^أهلاً يا دكتورة، أنا يحيى \(DS-000022\)\. امتحان «Quiz 5» قفل/);
  // No WhatsApp in the settings: the paper stays, with nothing to press.
  assert.equal(paperView(card(5, "expired"), { ...asker, whatsapp: "" }).href, null);

  const done = paperView(card(8, "submitted", { latest: latest(80, "2026-12-16T10:00:00Z", 85) }), asker);
  assert.deepEqual([done.state, done.when, done.cta, done.action, done.href, done.score],
    ["اتسلم", "سلّمته 16 ديسمبر", "افتح التقرير", "done", "/exams/attempt/80/report", 85]);
});

test("the rules before an exam", () => {
  const rules = preStartRules(card(1, "available", { max_attempts: 3, attempts_used: 1 }));
  assert.equal(rules[0], "10 أسئلة في 15 دقيقة، والوقت بيعدّ من أول ما تبدأ.");
  assert.equal(rules.at(-1), "فاضلك 2 محاولات.");
  assert.equal(preStartRules(card(1, "available", { max_attempts: 2, attempts_used: 1 })).at(-1), "دي آخر محاولة ليك.");
  // One attempt: no attempts line. Started: carry on where she stopped.
  assert.equal(preStartRules(card(1, "available")).length, 4);
  assert.equal(preStartRules(card(1, "in_progress", { max_attempts: 3 }))[0], "الوقت شغال من ساعة ما بدأت، كمّل من مكان ما وقفت.");
  assert.equal(preStartRules(card(1, "in_progress", { max_attempts: 3 })).length, 4);
});

test("an Advanced student's Basics quiz says it is practice with no points (QUESTIONS 12)", () => {
  assert.equal(paperView(card(4, "available", { review: true }), asker).meta, `10 أسئلة · 15 دقيقة · ${PRACTICE_NOTE}`);
  assert.equal(paperView(card(4, "available"), asker).meta, "10 أسئلة · 15 دقيقة");
  assert.match(preStartRules(card(1, "available", { review: true })).at(-1)!, /مش بيجيب نقط/);
  assert.equal(preStartRules(card(1, "available")).length, 4);
});

test("a locked try says why, offers no «كمّل», and asks on WhatsApp (foundation rule 1.3.8)", () => {
  const why = "اتقفل عشان خرجت من صفحة الامتحان أكتر من المسموح";
  const locked = card(7, "locked", { open_attempt_status: "locked", lock_reason: why });
  assert.equal(examTab(locked), "now");
  const v = paperView(locked, asker);
  assert.deepEqual([v.state, v.when, v.cta, v.action, v.external],
    ["اتقفل", `${why} · لو وقته خلص، اللي حليته هيتسلم لوحده`, "اطلب من د. سعاد تفتحه", "quiet", true]);
  assert.equal(new URL(v.href!).searchParams.get("text"), unlockMessage("Quiz 7", asker));
  assert.match(unlockMessage("Quiz 7", asker), /^أهلاً يا دكتورة، أنا يحيى \(DS-000022\)\. امتحان «Quiz 7» اتقفل/);
  // No WhatsApp in the settings: nothing to press, and still no «كمّل».
  const quiet = paperView(locked, { ...asker, whatsapp: "" });
  assert.deepEqual([quiet.cta, quiet.href, quiet.external], ["اتقفل", null, false]);
});
