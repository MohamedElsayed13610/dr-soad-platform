/**
 * The student's exam list (PHASE-R R6, design v2 Exams.dc.html): three tabs and the words on each
 * paper. Pure, so the rules are unit tested (unit/student-exams.test.ts).
 */
import { cairoDate, cairoDayDateTime } from "@/lib/cairo-time";
import type { ExamKind, PaperAction } from "@/lib/objects";
import { whatsappWithText } from "@/lib/parent";
import type { StudentExamCard } from "@/lib/types";

export type ExamTab = "now" | "late" | "done";

export const EXAM_TABS: { key: ExamTab; label: string; empty: string }[] = [
  { key: "now", label: "الحالية", empty: "مفيش امتحانات مفتوحة دلوقتي." },
  { key: "late", label: "متأخرة", empty: "مفيش حاجة متأخرة. برافو." },
  { key: "done", label: "اتسلمت", empty: "لسه ما سلّمتش أي امتحان." },
];

/** `?tab=` → a tab; anything else is «الحالية». */
export function parseExamTab(value: string | null | undefined): ExamTab {
  return value === "late" || value === "done" ? value : "now";
}

/** Upcoming, open and started exams are «الحالية»; a closed exam she never handed in is «متأخرة»;
 *  everything handed in (or closed after she handed it in) is «اتسلمت» and opens its report (D8, D9). */
export function examTab(exam: Pick<StudentExamCard, "status" | "latest">): ExamTab {
  if (exam.status === "upcoming" || exam.status === "available" || exam.status === "in_progress" || exam.status === "locked") return "now";
  if (exam.status === "expired" && !exam.latest?.attempt_id) return "late";
  return "done";
}

const time = (iso: string | null | undefined, fallback: number) => (iso ? new Date(iso).getTime() : fallback);

/** One tab's papers, in the order she needs them: a started exam first, then the soonest deadline,
 *  then the ones not open yet; late and handed-in papers newest first. */
export function examsIn(tab: ExamTab, exams: StudentExamCard[]): StudentExamCard[] {
  const list = exams.filter((e) => examTab(e) === tab);
  if (tab === "now") {
    const rank = (e: StudentExamCard) => (e.status === "in_progress" || e.status === "locked" ? 0 : e.status === "available" ? 1 : 2);
    return list.sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? time(a.starts_at, Infinity) - time(b.starts_at, Infinity) : time(a.ends_at, Infinity) - time(b.ends_at, Infinity)));
  }
  if (tab === "late") return list.sort((a, b) => time(b.ends_at, 0) - time(a.ends_at, 0));
  return list.sort((a, b) => time(b.latest?.submitted_at, 0) - time(a.latest?.submitted_at, 0));
}

/** «عندك 2 امتحان مفتوح و1 متأخر» (design), or a calm line when there's nothing to do. */
export function examsSummary(exams: StudentExamCard[]): string {
  const open = exams.filter((e) => e.status === "available" || e.status === "in_progress").length;
  const late = exams.filter((e) => examTab(e) === "late").length;
  if (!open && !late) return "مفيش امتحان مستنيك دلوقتي";
  // The design's line; a zero half is left out («و0 متأخر» reads oddly).
  if (!late) return `عندك ${open} امتحان مفتوح`;
  if (!open) return `عندك ${late} امتحان متأخر`;
  return `عندك ${open} امتحان مفتوح و${late} متأخر`;
}

/** «10 أسئلة» / «50 سؤال» / «سؤال واحد». */
export function questionsLabel(n: number): string {
  if (n === 1) return "سؤال واحد";
  return `${n} ${n >= 3 && n <= 10 ? "أسئلة" : "سؤال"}`;
}

export type PaperView = {
  kind: ExamKind;
  title: string;
  meta: string;
  state: string;
  when: string;
  cta: string;
  action: PaperAction;
  /** Null: nothing to open yet (not open, or no WhatsApp to ask on). */
  href: string | null;
  external: boolean;
  late: boolean;
  score: number | null;
};

export type Asker = { name: string; code: string | null; whatsapp: string | null | undefined };

/** The ready WhatsApp message for a late exam: nothing is sent, she presses send herself. */
export function reopenMessage(title: string, asker: Pick<Asker, "name" | "code">): string {
  const first = asker.name.trim().split(/\s+/)[0] || asker.name;
  return `أهلاً يا دكتورة، أنا ${first}${asker.code ? ` (${asker.code})` : ""}. امتحان «${title}» قفل قبل ما أحله، ممكن تفتحيهولي تاني؟`;
}

/** An Advanced student's Basics quiz (QUESTIONS 12): still open, as practice that pays no points. */
export const PRACTICE_NOTE = "تدريب من غير نقط";

/** The ready WhatsApp message for a locked try: nothing is sent, she presses send herself. */
export function unlockMessage(title: string, asker: Pick<Asker, "name" | "code">): string {
  const first = asker.name.trim().split(/\s+/)[0] || asker.name;
  return `أهلاً يا دكتورة، أنا ${first}${asker.code ? ` (${asker.code})` : ""}. امتحان «${title}» اتقفل وأنا بحله، ممكن تفتحيهولي؟`;
}

/** The words, button and link on one exam's paper (design v2 Exams `exams`). */
export function paperView(exam: StudentExamCard, asker: Asker): PaperView {
  const base = {
    kind: (exam.kind === "mock" ? "mock" : "quiz") as ExamKind,
    title: exam.title,
    meta: [questionsLabel(exam.question_count), `${exam.duration} دقيقة`, exam.review ? PRACTICE_NOTE : null].filter(Boolean).join(" · "),
    external: false,
    late: false,
    score: null,
  };
  const tab = examTab(exam);
  if (tab === "done") {
    const at = exam.latest?.submitted_at;
    return {
      ...base,
      state: "اتسلم",
      when: at ? `سلّمته ${cairoDate(at)}` : "اتسلم",
      cta: "افتح التقرير",
      action: "done",
      href: exam.latest?.attempt_id ? `/exams/attempt/${exam.latest.attempt_id}/report` : null,
      score: exam.latest?.percentage ?? null,
    };
  }
  if (tab === "late") {
    const ask = whatsappWithText(asker.whatsapp, reopenMessage(exam.title, asker));
    return {
      ...base,
      state: "",
      when: exam.ends_at ? `قفل ${cairoDayDateTime(exam.ends_at)}` : "قفل",
      cta: "اطلب من د. سعاد تفتحه",
      action: "quiet",
      href: ask,
      external: !!ask,
      late: true,
    };
  }
  // Foundation rule 1.3.8: a locked try says why and has no «كمّل»; she can ask on WhatsApp, and
  // when its time ends it is handed in with what she saved.
  if (exam.status === "locked") {
    const ask = whatsappWithText(asker.whatsapp, unlockMessage(exam.title, asker));
    return {
      ...base,
      state: "اتقفل",
      when: `${exam.lock_reason || "اتقفل"} · لو وقته خلص، اللي حليته هيتسلم لوحده`,
      cta: ask ? "اطلب من د. سعاد تفتحه" : "اتقفل",
      action: "quiet",
      href: ask,
      external: !!ask,
    };
  }
  if (exam.status === "upcoming") {
    return {
      ...base,
      state: "لسه ما فتحش",
      when: exam.starts_at ? `هيفتح ${cairoDayDateTime(exam.starts_at)}` : "هيفتح قريب",
      cta: "لسه شوية",
      action: "quiet",
      href: null,
    };
  }
  // A try the admin opened again (granted) has not started: its clock runs from «ابدأ».
  const reopened = exam.open_attempt_status === "granted";
  const started = exam.status === "in_progress" && !reopened;
  return {
    ...base,
    state: reopened ? "اتفتحلك تاني" : started ? "بدأته" : "مفتوح",
    when: reopened ? "د. سعاد فتحتهولك تاني" : exam.ends_at ? `لحد ${cairoDayDateTime(exam.ends_at)}` : "مفتوح من غير ميعاد",
    cta: started ? "كمّل الامتحان" : "ابدأ الامتحان",
    action: "go",
    href: `/exams/${exam.id}`,
  };
}

/** The rules before an exam, as a short checklist (R6: "rules as a short checklist"). */
export function preStartRules(exam: Pick<StudentExamCard, "status" | "question_count" | "duration" | "max_attempts" | "attempts_used"> & { open_attempt_status?: StudentExamCard["open_attempt_status"]; review?: boolean }): string[] {
  const started = exam.status === "in_progress" && exam.open_attempt_status !== "granted";
  const left = exam.max_attempts - exam.attempts_used;
  return [
    started
      ? "الوقت شغال من ساعة ما بدأت، كمّل من مكان ما وقفت."
      : `${questionsLabel(exam.question_count)} في ${exam.duration} دقيقة، والوقت بيعدّ من أول ما تبدأ.`,
    "إجاباتك بتتحفظ لوحدها، ولو النت فصل كمّل من نفس المكان.",
    "خليك في صفحة الامتحان: الخروج منها بيتسجل.",
    "لو الوقت خلص، اللي حليته بيتسلم لوحده.",
    ...(!started && exam.max_attempts > 1 ? [left <= 1 ? "دي آخر محاولة ليك." : `فاضلك ${left} محاولات.`] : []),
    ...(exam.review ? ["ده تدريب على البيزكس: درجته بتظهر في التقرير بس مش بيجيب نقط."] : []),
  ];
}
