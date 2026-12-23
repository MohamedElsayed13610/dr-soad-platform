// The students screen as folders (PHASE-R R6 `students` row, design v2 Main `students`). Pure, unit-tested
// in unit/student-folders.test.ts.
import { studentCount } from "@/lib/groups";
import { groupPair, type ObjectPair } from "@/lib/object-palette";
import type { StudentRow, SubscriptionStatus } from "@/lib/types";

/** A student with no group: a plain plum folder, not one of the eight group pairs. */
export const NO_GROUP_PAIR: ObjectPair = { front: "#5B4A66", deep: "#3A2B45", inkDark: "#C9B6D6", name: "من غير جروب" };

export const SUBSCRIPTION_WORD: Record<SubscriptionStatus, string> = {
  active: "نشط",
  pending: "مستني مراجعة",
  expired: "خلص",
  suspended: "موقوف",
};

/** What the teacher must see on the folder's sheet, in red: the account off, or the subscription not active. */
export function folderNote(row: Pick<StudentRow, "is_active" | "effective_subscription">): string | null {
  if (!row.is_active) return "الحساب مقفول";
  if (row.effective_subscription === "expired") return "الاشتراك خلص";
  if (row.effective_subscription === "pending") return "اشتراكه مستني مراجعة";
  if (row.effective_subscription === "suspended") return "الاشتراك موقوف";
  return null;
}

/** The folder's props from a list row. */
export function folderOf(row: StudentRow) {
  return {
    name: row.full_name,
    phone: row.phone || undefined,
    address: row.address || undefined,
    groupName: row.group_name ?? "من غير جروب",
    pair: row.group_name ? groupPair(row.group_color) : NO_GROUP_PAIR,
    sticker: row.sticker ?? "لسه بادئ",
    level: row.average_percent,
    note: folderNote(row) ?? undefined,
  };
}

/** The line under «الطلبة»: «24 طالب» (or the picking hint). */
export function studentsSub(total: number, picking: boolean): string {
  if (picking) return "دوسي على الفولدرات اللي عايزة تنقليها";
  return total ? `${total} طالب` : "لسه مفيش طلبة";
}

export type FolderFilters = { group_id?: number; no_group?: boolean; subscription?: SubscriptionStatus; page: number };

const SUBSCRIPTIONS = new Set<string>(["active", "pending", "expired", "suspended"]);

/** The screen's filters live in the URL (the admin home links to `?subscription=expired`, `?no_group=1`). */
export function parseFolderFilters(params: URLSearchParams): FolderFilters {
  const group = Number(params.get("group"));
  const sub = params.get("subscription") ?? "";
  const page = Number(params.get("page"));
  return {
    group_id: Number.isInteger(group) && group > 0 ? group : undefined,
    no_group: params.get("no_group") === "1" || undefined,
    subscription: SUBSCRIPTIONS.has(sub) ? (sub as SubscriptionStatus) : undefined,
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** «اخترتي 3 طلبة» on the selection bar. */
export function pickedText(n: number): string {
  return n ? `اخترتي ${studentCount(n)}` : "لسه ما اخترتيش حد";
}
