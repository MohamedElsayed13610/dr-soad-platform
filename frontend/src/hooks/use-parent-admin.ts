"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ParentPortalCreated, StudentNote } from "@/lib/types";

/** Parent portal and teacher notes on the admin student profile (SPEC §12). Each change refreshes
 * the profile's one overview request. */
function useRefresh(studentId: number) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["admin", "students", studentId, "overview"] });
}

export function usePortalActions(studentId: number) {
  const refresh = useRefresh(studentId);
  const base = `/admin/students/${studentId}/parent-portal`;
  return {
    enable: useMutation({
      mutationFn: (body: { name: string; phone: string; relation: string }) => api.post<ParentPortalCreated>(base, body),
      onSuccess: refresh,
    }),
    reset: useMutation({ mutationFn: () => api.post<ParentPortalCreated>(`${base}/reset`), onSuccess: refresh }),
    disable: useMutation({ mutationFn: () => api.delete<void>(base), onSuccess: refresh }),
  };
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
