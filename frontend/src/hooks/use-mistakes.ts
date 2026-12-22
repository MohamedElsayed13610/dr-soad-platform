"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AttemptPayload, MistakesOut } from "@/lib/types";

/** SPEC §7 «أخطائي». Grading changes it, so useSubmitAttempt invalidates this key. */
export function useMistakes() {
  return useQuery<MistakesOut>({
    queryKey: ["me", "mistakes"],
    queryFn: () => api.get<MistakesOut>("/me/mistakes"),
  });
}

/** Builds her review quiz from the chosen lessons and starts it; the caller opens the runner. */
export function useStartPractice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { lesson_ids: number[]; count: number }) => api.post<AttemptPayload>("/me/mistakes/practice", body),
    onSuccess: (attempt) => queryClient.setQueryData(["me", "attempts", attempt.attempt_id], attempt),
  });
}
