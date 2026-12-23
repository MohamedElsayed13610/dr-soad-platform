"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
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

export interface ParentMe {
  full_name: string;
  relation: string;
}

/** /parent/login: the child's code + the parent's phone (SPEC §16 D11). Errors are shown on the
 * page (one generic message, or the lock), not as a toast. */
export function useParentLogin() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation<ParentMe, ApiError, { student_code: string; phone: string }>({
    mutationFn: (body) => api.post<ParentMe>("/parent/auth/login", body),
    meta: { silent: true },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["parent"] });
      router.replace("/parent");
    },
  });
}

export function useParentLogout() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => api.post<void>("/parent/auth/logout"),
    onSettled: () => {
      queryClient.removeQueries({ queryKey: ["parent"] });
      router.replace("/parent/login");
    },
  });
}

/** «+ ابن تاني» (SPEC §16 D12): answers the parent's children after adding. */
export function useAddChild() {
  const queryClient = useQueryClient();
  return useMutation<{ id: number; full_name: string }[], ApiError, string>({
    mutationFn: (student_code) => api.post<{ id: number; full_name: string }[]>("/parent/children", { student_code }),
    meta: { silent: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["parent", "overview"] }),
  });
}
