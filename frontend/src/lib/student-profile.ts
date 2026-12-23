// Helpers for the admin student file; unit-tested in unit/student-profile.test.ts.
import { cairoDayMonth } from "@/lib/cairo-time";
import type { SubscriptionStatus } from "@/lib/types";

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
