"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ParentPortal, StudentNote, StudentOverview } from "@/lib/types";

/** Parent portal switch and teacher notes on the admin student profile (SPEC §12, Phase R4). Each change refreshes
 * the profile's one overview request. */
function useRefresh(studentId: number) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["admin", "students", studentId, "overview"] });
}

/** «بوابة ولي الأمر» switch (Phase R4). The answer is the new state: it goes straight into the
 * profile, so the switch and the header chip change without waiting for the profile to reload. */
export function usePortalSwitch(studentId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api.put<ParentPortal>(`/admin/students/${studentId}/parent-portal`, { enabled }),
    onSuccess: (portal) =>
      queryClient.setQueryData<StudentOverview>(["admin", "students", studentId, "overview"], (old) => (old ? { ...old, parent_portal: portal } : old)),
  });
}

export function useNoteActions(studentId: number) {
  const refresh = useRefresh(studentId);
  return {
    add: useMutation({
      mutationFn: (body: { body: string; visible_to_parent: boolean }) => api.post<StudentNote>(`/admin/students/${studentId}/notes`, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: number; body?: string; visible_to_parent?: boolean }) => api.patch<StudentNote>(`/admin/notes/${id}`, body),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.delete<void>(`/admin/notes/${id}`), onSuccess: refresh }),
  };
}
