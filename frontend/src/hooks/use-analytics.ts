"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AnalyticsOut, AnalyticsStage } from "@/lib/types";

/** «تحليلاتي». No stage = her current stage; the answer is also cached under its own stage, so opening
 *  that tab afterwards costs no request. Grading changes it (useSubmitAttempt invalidates ["me","analytics"]). */
export function useAnalytics(stage: AnalyticsStage | null) {
  const queryClient = useQueryClient();
  return useQuery<AnalyticsOut>({
    queryKey: ["me", "analytics", stage ?? "current"],
    queryFn: async () => {
      const data = await api.get<AnalyticsOut>(stage ? `/me/analytics?stage=${stage}` : "/me/analytics");
      if (!stage) queryClient.setQueryData(["me", "analytics", data.stage], data);
      return data;
    },
    placeholderData: keepPreviousData,
  });
}
