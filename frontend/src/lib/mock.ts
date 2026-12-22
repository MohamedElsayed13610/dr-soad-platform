// Mock exams (SPEC §6.2): template, images, key, lesson tags by range, save to the bank.
import type { AdminExamDetail, ExamQuestionOut, LessonRange, MockBlueprint } from "@/lib/types";

export const MOCK_STEPS = ["القالب والمصدر", "الأسئلة والمفتاح والدروس", "الميعاد والنشر"];

export const TEMPLATES = [
  { value: "est1_math", label: "EST I Math", questions: 50, ready: true },
  { value: "sat_math", label: "SAT Math", questions: 44, ready: false }, // two modules: P8
] as const;

/** The mock's template info, kept in `exam.blueprint` by the server. */
export function mockBlueprint(exam: Pick<AdminExamDetail, "kind" | "blueprint">): MockBlueprint | null {
  if (exam.kind !== "mock" || !exam.blueprint) return null;
  const b = exam.blueprint as unknown as Partial<MockBlueprint>;
  return b.template && b.questions ? { template: b.template, questions: b.questions, source_label: b.source_label ?? "" } : null;
}

/** File names in the order she numbered them: q2 before q10. */
export const naturalCompare = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

const sorted = (qs: ExamQuestionOut[]) => [...qs].sort((a, b) => a.position - b.position);

/** What is done for each part of step 2. */
export function readiness(questions: ExamQuestionOut[], size: number) {
  const qs = sorted(questions);
  const keyed = qs.filter((q) => q.choices.filter((c) => c.is_correct).length === 1).length;
  return {
    images: qs.length,
    size,
    full: qs.length === size,
    keyed,
    keyDone: qs.length > 0 && keyed === qs.length,
    tagged: qs.filter((q) => q.lesson_id).length,
    inBank: qs.filter((q) => q.bank_question_id).length,
  };
}

/** The key already on the exam, as letters, so the box starts filled. */
export const currentKey = (questions: ExamQuestionOut[]) =>
  sorted(questions)
    .map((q) => q.choices.find((c) => c.is_correct)?.label ?? "")
    .join("");

/** Per-question tags folded into ranges: "س 1–20 → Solving Equations". */
export function tagRanges(questions: ExamQuestionOut[]): LessonRange[] {
  const out: LessonRange[] = [];
  for (const q of sorted(questions)) {
    const last = out[out.length - 1];
    if (last && last.lesson_id === q.lesson_id && last.to_position === q.position - 1) last.to_position = q.position;
    else out.push({ from_position: q.position, to_position: q.position, lesson_id: q.lesson_id });
  }
  return out;
}

/** Checks one range row before it is sent. */
export function rangeError(from: number, to: number, count: number): string | null {
  if (!count) return "ارفعي الصور الأول";
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1) return "اكتبي أرقام الأسئلة";
  if (to < from) return "آخر سؤال لازم يبقى بعد أول سؤال";
  if (to > count) return `الموك فيه ${count} سؤال بس`;
  return null;
}
