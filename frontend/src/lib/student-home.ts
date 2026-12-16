// Pure helpers for the student home (design Student-Home); unit-tested in unit/student-home.test.ts.
import type { CourseCard, LeaderboardRow, PointsCardOut } from "@/lib/types";

/** "فاضلك 3 دروس", with Arabic number agreement. */
export function lessonsLeftText(n: number): string {
  if (n <= 0) return "خلصت كل الدروس";
  if (n === 1) return "فاضلك درس واحد";
  if (n === 2) return "فاضلك درسين";
  if (n <= 10) return `فاضلك ${n} دروس`;
  return `فاضلك ${n} درس`;
}

export function heroTitle(points: PointsCardOut | null, course: CourseCard | undefined): string {
  if (!points) return "مستنيين نضيفك لجروب";
  if (points.stage === "advanced") {
    return points.exams_total ? `إنت في كورس الأدفانسد · حلّيت ${points.exams_done} موك من ${points.exams_total}` : "إنت في كورس الأدفانسد";
  }
  if (points.stage === "basics") {
    return course ? `إنت في كورس البيزكس · ${lessonsLeftText(course.lesson_count - course.completed_count)}` : "إنت في كورس البيزكس";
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
