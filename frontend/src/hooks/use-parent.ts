"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ParentOverview } from "@/lib/parent";
import type { MonthlyReport } from "@/lib/reports";

/** The parent portal in one request per child (SPEC §12); the tabs share it. null = the first child. */
export function useParentOverview(childId: number | null) {
  return useQuery({
    queryKey: ["parent", "overview", childId],
    queryFn: () => api.get<ParentOverview>(childId === null ? "/parent/overview" : `/parent/overview?child_id=${childId}`),
    // Switching child keeps the current screen until the other one arrives.
    placeholderData: (previous) => previous,
  });
}

/** التقارير tab: one child's month (opening it shows "اتفتح" to the admin). */
export function useParentReport(childId: number, month: string) {
  return useQuery({
    queryKey: ["parent", "report", childId, month],
    queryFn: () => api.get<MonthlyReport>(`/parent/report?child_id=${childId}&month=${month}`),
  });
}
