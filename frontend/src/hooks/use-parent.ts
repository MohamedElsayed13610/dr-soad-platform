"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ParentOverview } from "@/lib/parent";

/** The parent portal in one request per child (SPEC §12); the tabs share it. null = the first child. */
export function useParentOverview(childId: number | null) {
  return useQuery({
    queryKey: ["parent", "overview", childId],
    queryFn: () => api.get<ParentOverview>(childId === null ? "/parent/overview" : `/parent/overview?child_id=${childId}`),
    // Switching child keeps the current screen until the other one arrives.
    placeholderData: (previous) => previous,
  });
}
