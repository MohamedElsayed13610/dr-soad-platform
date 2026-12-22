"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { PointEvent } from "@/lib/types";

/** «نقطي جت منين»: loaded only when she opens the list, so the home page stays one request. */
export function useMyPointsHistory(enabled: boolean) {
  return useQuery({
    queryKey: ["me", "points", "history"],
    queryFn: () => api.get<PointEvent[]>("/me/points/history"),
    enabled,
    staleTime: 0,
  });
}

/** The same list on the student file (admin), loaded when it is opened. */
export function useStudentPointsHistory(studentId: number, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "students", studentId, "points-history"],
    queryFn: () => api.get<PointEvent[]>(`/admin/students/${studentId}/points/history`),
    enabled: enabled && Number.isFinite(studentId),
    staleTime: 0,
  });
}
