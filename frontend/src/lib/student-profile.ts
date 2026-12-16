// Helpers for the admin student profile (design Admin-Student); unit-tested in unit/student-profile.test.ts.
import { cairoDayMonth } from "@/lib/cairo-time";
import type { CourseStage } from "@/lib/courses";
import { scoreTone } from "@/lib/stickers";
import type { StudentOverview, SubscriptionStatus } from "@/lib/types";

const ORDINALS = ["الأول", "التاني", "التالت", "الرابع", "الخامس", "السادس", "السابع", "التامن", "التاسع", "العاشر"];

/** "التاني في الجروب" (design), "رقم 14 في الجروب" past ten. */
export function rankText(rank: number): string {
  return `${ORDINALS[rank - 1] ?? `رقم ${rank}`} في الجروب`;
}

export function dayMonth(iso: string): string {
  const { day, month } = cairoDayMonth(iso);
  return `${day} ${month}`;
}

/** Header chip: "نشط لحد 31 يناير" and the other states. */
export function subscriptionChip(status: SubscriptionStatus, expiresAt: string | null): { text: string; tone: "success" | "warning" | "danger" } {
  if (status === "active") return { text: expiresAt ? `نشط لحد ${dayMonth(expiresAt)}` : "نشط", tone: "success" };
  if (status === "pending") return { text: "قيد المراجعة", tone: "warning" };
  if (status === "suspended") return { text: "موقوف", tone: "danger" };
  return { text: "منتهي", tone: "danger" };
}

export const STAGE_NAME: Record<CourseStage, string> = { basics: "البيزكس", advanced: "الأدفانسد" };

export function examKind(stage: CourseStage | null): string | null {
  if (stage === "basics") return "كويز · بيزكس";
  if (stage === "advanced") return "موك · أدفانسد";
  return null;
}

export const ATTENDANCE_LOOK: Record<StudentOverview["attendance"]["recent"][number]["status"], { color: string; label: string }> = {
  present: { color: "#2FB572", label: "حاضر" },
  late: { color: "#E9A23B", label: "متأخر" },
  absent: { color: "#E5534B", label: "غايب" },
  excused: { color: "#9AA8E8", label: "بعذر" },
};

/** Bar colours of the design's tone(): green ≥ 80, amber ≥ 50, red below. */
export const TONE_COLOR = { success: "#2FB572", warning: "#E9A23B", danger: "#E5534B" } as const;

export interface ScoreBar {
  label: string;
  title: string;
  percent: number;
  tone: "success" | "warning" | "danger";
}

/** The "الدرجات" chart: that stage's last 10 results, oldest first (ك1…, موك 1…). */
export function scoreBars(exams: StudentOverview["exams"], stage: CourseStage): ScoreBar[] {
  const shown = exams.filter((e) => e.stage === stage).slice(0, 10).reverse();
  return shown.map((e, i) => ({
    label: stage === "basics" ? `ك${i + 1}` : `موك ${i + 1}`,
    title: e.exam_title,
    percent: Math.max(0, Math.min(100, Math.round(e.percentage))),
    tone: scoreTone(e.percentage),
  }));
}

/** "دقيقة واحدة", "دقيقتين", "6 دقايق", "15 دقيقة". */
export function minutesText(n: number): string {
  if (n === 1) return "دقيقة واحدة";
  if (n === 2) return "دقيقتين";
  if (n >= 3 && n <= 10) return `${n} دقايق`;
  return `${n} دقيقة`;
}
