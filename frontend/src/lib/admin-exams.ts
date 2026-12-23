// The admin exams list (PHASE-R R6): papers grouped by stage. Pure, unit-tested in unit/admin-exams.test.ts.
import type { ExamPaperProps } from "@/components/objects/exam-paper";
import { cairoDayDateTime } from "@/lib/cairo-time";
import { stageLabel } from "@/lib/courses";
import { questionsLabel } from "@/lib/student-exams";
import type { AdminExamRow } from "@/lib/types";

export const EXAM_STATE_WORD: Record<AdminExamRow["state"], string> = {
  draft: "مسودة",
  upcoming: "لسه ما بدأش",
  available: "مفتوح دلوقتي",
  ended: "خلص",
};

/** «لسه محدش حلّه», «طالب واحد حلّه», «5 حلّوه». */
export function solvedLabel(n: number): string {
  if (n <= 0) return "لسه محدش حلّه";
  if (n === 1) return "طالب واحد حلّه";
  if (n === 2) return "طالبين حلّوه";
  return `${n} حلّوه`;
}

export function adminPaper(exam: AdminExamRow): Omit<ExamPaperProps, "index" | "morph"> {
  const facts = [exam.question_count ? questionsLabel(exam.question_count) : "لسه مفيش أسئلة", `${exam.duration_minutes} دقيقة`];
  if (exam.state !== "draft") facts.push(solvedLabel(exam.attempts_count));
  if (exam.average_score != null) facts.push(`متوسط ${Math.round(exam.average_score)}%`);
  if (exam.locked_count > 0) facts.push(exam.locked_count === 1 ? "محاولة مقفولة" : `${exam.locked_count} محاولات مقفولة`);
  const when =
    exam.state === "draft"
      ? "مش منشور، الطلبة مش شايفينه"
      : exam.state === "upcoming"
        ? exam.starts_at ? `هيفتح ${cairoDayDateTime(exam.starts_at)}` : "هيفتح قريب"
        : exam.state === "available"
          ? exam.ends_at ? `لحد ${cairoDayDateTime(exam.ends_at)}` : "مفتوح من غير ميعاد"
          : exam.ends_at ? `قفل ${cairoDayDateTime(exam.ends_at)}` : "قفل";
  return {
    kind: exam.kind === "mock" ? "mock" : "quiz",
    title: exam.title,
    meta: facts.join(" · "),
    state: [EXAM_STATE_WORD[exam.state], exam.group_name].filter(Boolean).join(" · "),
    when,
    cta: exam.state === "draft" ? "كمّلي الامتحان" : "افتحي الامتحان",
    action: exam.state === "available" ? "go" : exam.state === "draft" ? "quiet" : "done",
    href: `/admin/exams/${exam.id}`,
  };
}

/** «امتحان واحد», «امتحانين», «5 امتحانات», «12 امتحان». */
export function examsCount(n: number): string {
  if (n === 1) return "امتحان واحد";
  if (n === 2) return "امتحانين";
  return n >= 3 && n <= 10 ? `${n} امتحانات` : `${n} امتحان`;
}

const ORDER = ["est:basics", "est:advanced", "sat:basics", "sat:advanced"];

/** The papers by stage, in course order (EST then SAT, Basics then Advanced); an exam with no stage last. */
export function byStage(rows: AdminExamRow[]): { key: string; title: string; items: AdminExamRow[] }[] {
  const groups = new Map<string, AdminExamRow[]>();
  for (const row of rows) {
    const key = row.track && row.stage ? `${row.track}:${row.stage}` : "none";
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([key, items]) => {
      const [track, stage] = key.split(":") as ["est" | "sat", "basics" | "advanced"];
      return { key, title: key === "none" ? "من غير مرحلة" : stageLabel(track, stage), items };
    });
}
