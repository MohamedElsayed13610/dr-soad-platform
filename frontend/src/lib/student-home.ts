// Pure helpers for the student home (design Student-Home); unit-tested in unit/student-home.test.ts.
import { whatsappWithText } from "@/lib/parent";
import type { CourseStage } from "@/lib/courses";
import type { AccessBlockedReason, CourseCard, LeaderboardRow, PointsCardOut, StudentExamCard } from "@/lib/types";

/** Why the home is closed, in her words, and what the WhatsApp message asks (PHASE-R R6). */
export const ACCESS_BLOCKED: Record<AccessBlockedReason, { text: string; ask: string }> = {
  subscription_expired: { text: "اشتراكك خلص. كلّم د. سعاد تجدّده وترجع لدروسك.", ask: "اشتراكي خلص وعايز أجدده." },
  subscription_pending: { text: "اشتراكك لسه بيتراجع، وهيتفعّل قريب.", ask: "اشتراكي لسه مستني التفعيل." },
  subscription_suspended: { text: "اشتراكك واقف دلوقتي. كلّم د. سعاد تعرف السبب.", ask: "اشتراكي واقف، ممكن أعرف السبب؟" },
};

/** The ready WhatsApp chat to Dr. Soad about it, or null with no WhatsApp in the settings. */
export function blockedAsk(reason: AccessBlockedReason, name: string, code: string | null | undefined, whatsapp: string | null | undefined): string | null {
  const first = name.trim().split(/\s+/)[0] || name;
  return whatsappWithText(whatsapp, `أهلاً يا دكتورة، أنا ${first}${code ? ` (${code})` : ""}. ${ACCESS_BLOCKED[reason].ask}`);
}

/** "فاضلك 3 دروس", with Arabic number agreement. */
export function lessonsLeftText(n: number): string {
  if (n <= 0) return "خلصت كل الدروس";
  if (n === 1) return "فاضلك درس واحد";
  if (n === 2) return "فاضلك درسين";
  if (n <= 10) return `فاضلك ${n} دروس`;
  return `فاضلك ${n} درس`;
}

/** The next-exam card's words. They follow the exam (a quiz is never called a mock, even for a student
 * already in Advanced, who can still open the Basics quizzes); the student's stage only when the kind is unknown. */
export function nextExamWords(kind: StudentExamCard["kind"], stage: CourseStage | null): { kicker: string; cta: string } {
  const which = kind === "mock" ? "mock" : kind === "basic" ? "quiz" : stage === "advanced" ? "mock" : stage === "basics" ? "quiz" : "exam";
  if (which === "mock") return { kicker: "الموك الجاي", cta: "ادخل الموك" };
  if (which === "quiz") return { kicker: "الكويز الجاي", cta: "ابدأ الكويز" };
  return { kicker: "الامتحان الجاي", cta: "ابدأ الامتحان" };
}

export function heroTitle(points: PointsCardOut | null, course: CourseCard | undefined): string {
  if (!points) return "مستنيين نضيفك لجروب";
  if (points.stage === "advanced") {
    return points.exams_total ? `إنت في الأدفانسد · حلّيت ${points.exams_done} موك من ${points.exams_total}` : "إنت في الأدفانسد";
  }
  if (points.stage === "basics") {
    return course ? `إنت في البيزكس · ${lessonsLeftText(course.lesson_count - course.completed_count)}` : "إنت في البيزكس";
  }
  return `إنت في جروب ${points.group_name}`;
}

const SHOWN = 8;

/** The top rows, plus the student's own row when they're further down (design shows 8 rows). */
export function visibleRows(board: LeaderboardRow[]): (LeaderboardRow | "gap")[] {
  if (board.length <= SHOWN) return board;
  const top = board.slice(0, SHOWN - 1);
  const me = board.find((r) => r.is_me);
  if (!me || top.includes(me)) return board.slice(0, SHOWN);
  return [...top, "gap", me];
}
