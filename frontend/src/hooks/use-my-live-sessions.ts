"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { JoinResponse, LivePage } from "@/lib/types";

/** Design Student-Live in one request. No polling: the page's own clock moves it from countdown to
 * «ادخل الحصة» to live, and it refetches once when the session it shows ends (P-SEC fewer requests). */
export function useMyLivePage() {
  return useQuery<LivePage>({
    queryKey: ["me", "live"],
    queryFn: () => api.get<LivePage>("/me/live"),
  });
}

export function useJoinLiveSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: number) => api.post<JoinResponse>(`/me/live-sessions/${sessionId}/join`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["me", "live-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["me", "live"] });
    },
  });
}
