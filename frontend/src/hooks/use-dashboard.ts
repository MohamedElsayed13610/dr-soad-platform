"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { DashboardOut } from "@/lib/types";

const dashboardQuery = queryOptions({
  queryKey: ["me", "dashboard"],
  queryFn: () => api.get<DashboardOut>("/me/dashboard"),
});

export function useDashboard() {
  return useQuery(dashboardQuery);
}

/** The dashboard as already cached by the home page; never fetches (the shell's bell dot). */
export function useCachedDashboard() {
  return useQuery({ ...dashboardQuery, enabled: false });
}
