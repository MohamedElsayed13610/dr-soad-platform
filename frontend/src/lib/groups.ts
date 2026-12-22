// Group copy helpers (SPEC §16 D3/D4, design v2 Main.dc.html).
import type { ApiError } from "@/lib/api";

/** «طالب واحد / طالبين / 3 طلبة» as the v2 design counts picked students. */
export function studentCount(n: number): string {
  if (n <= 0) return "لسه فاضي";
  if (n === 1) return "طالب واحد";
  if (n === 2) return "طالبين";
  return `${n} طلبة`;
}

/** The selection bar's line under «اختاري طلبة». */
export function pickedLabel(n: number): string {
  return n > 0 ? `اخترتي ${studentCount(n)}` : "لسه ما اخترتيش حد";
}

/** Error line of the group form: the design's wording where it has one, else the API's message. */
export function groupFormError(error: unknown): string {
  if (!error) return "";
  const err = error as Partial<ApiError>;
  if (err.code === "GROUP_NAME_TAKEN") return "فيه جروب بالاسم ده";
  if (err.code === "STAGE_DUPLICATED") return "المرحلة دي متسجلة أكتر من مرة، ومحتاجة مراجعة قبل ما نعمل جروب فيها";
  return typeof err.message === "string" && err.message ? err.message : "حصلت مشكلة، جربي تاني";
}
