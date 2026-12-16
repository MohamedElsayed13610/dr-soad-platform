"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import type { AdminGroup, GroupStandings, GroupsBoard, Page, StudentRow } from "@/lib/types";

export type GroupPayload = { name: string; description?: string; course_id?: number | null; schedule_text?: string };

export function useGroups(q?: string) {
  return useQuery<Page<AdminGroup>>({
    queryKey: ["admin", "groups", q],
    queryFn: () => api.get<Page<AdminGroup>>(`/admin/groups${q ? `?q=${encodeURIComponent(q)}` : ""}`),
    placeholderData: (prev) => prev,
  });
}

export function useGroup(id: number | null) {
  return useQuery<AdminGroup>({
    queryKey: ["admin", "groups", id],
    queryFn: () => api.get<AdminGroup>(`/admin/groups/${id}`),
    enabled: id !== null,
  });
}

export function useGroupMembers(id: number | null, q?: string) {
  return useQuery<Page<StudentRow>>({
    queryKey: ["admin", "groups", id, "members", q],
    queryFn: () => api.get<Page<StudentRow>>(`/admin/groups/${id}/members${q ? `?q=${encodeURIComponent(q)}` : ""}`),
    enabled: id !== null,
  });
}

function invalidateGroups(queryClient: ReturnType<typeof useQueryClient>, id?: number) {
  queryClient.invalidateQueries({ queryKey: ["admin", "groups"] });
  if (id) queryClient.invalidateQueries({ queryKey: ["admin", "groups", id] });
}

export function useCreateGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: GroupPayload) => api.post<AdminGroup>("/admin/groups", payload),
    onSuccess: () => invalidateGroups(queryClient),
    // Rendered inline in the create-group dialog — skip the global toast (app/providers.tsx).
    meta: { silent: true },
  });
}

export function useUpdateGroup(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: GroupPayload) => api.patch<AdminGroup>(`/admin/groups/${id}`, payload),
    onSuccess: () => invalidateGroups(queryClient, id),
  });
}

/** Surfaces the 409 GROUP_IN_USE payload (live_sessions/exams lists) to the caller for display. */
export function useDeleteGroup() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, number>({
    mutationFn: (id: number) => api.delete(`/admin/groups/${id}`),
    onSuccess: () => invalidateGroups(queryClient),
  });
}

export function useAddMembers(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (studentIds: number[]) => api.post<{ added: number }>(`/admin/groups/${groupId}/members`, { student_ids: studentIds }),
    onSuccess: () => invalidateGroups(queryClient, groupId),
  });
}

export function useRemoveMember(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (studentId: number) => api.delete(`/admin/groups/${groupId}/members/${studentId}`),
    onSuccess: () => invalidateGroups(queryClient, groupId),
  });
}

export function useAddByGrade(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ gradeLevel, dryRun }: { gradeLevel: string; dryRun: boolean }) =>
      api.post<{ would_add: number | null; added: number | null }>(`/admin/groups/${groupId}/members/by-grade`, { grade_level: gradeLevel, dry_run: dryRun }),
    onSuccess: (_data, variables) => {
      if (!variables.dryRun) invalidateGroups(queryClient, groupId);
    },
  });
}

export function useAssignCourse(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ courseId, expiresAt }: { courseId: number; expiresAt?: string | null }) =>
      api.put<AdminGroup>(`/admin/groups/${groupId}/courses/${courseId}`, { expires_at: expiresAt || null }),
    onSuccess: () => invalidateGroups(queryClient, groupId),
  });
}

export function useRemoveCourse(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (courseId: number) => api.delete<AdminGroup>(`/admin/groups/${groupId}/courses/${courseId}`),
    onSuccess: () => invalidateGroups(queryClient, groupId),
  });
}

// --- P1: lanes, standings and manual points (SPEC §4, design Admin-Groups) ---

/** Both lanes in one request: cards with progress, members, attendance and average. */
export function useGroupsBoard() {
  return useQuery<GroupsBoard>({
    queryKey: ["admin", "groups", "board"],
    queryFn: () => api.get<GroupsBoard>("/admin/groups/board"),
  });
}

const standingsKey = (id: number | null) => ["admin", "groups", id, "standings"] as const;

export function useGroupStandings(id: number | null) {
  return useQuery<GroupStandings>({
    queryKey: standingsKey(id),
    queryFn: () => api.get<GroupStandings>(`/admin/groups/${id}/standings`),
    enabled: id !== null,
  });
}

/** The answer is the group's new standings, so nothing is refetched after an edit. */
export function useSetPoints(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation<GroupStandings, ApiError, { studentId: number; points: number }>({
    mutationFn: ({ studentId, points }) => api.put<GroupStandings>(`/admin/groups/${groupId}/points/${studentId}`, { points }),
    onSuccess: (data) => queryClient.setQueryData(standingsKey(groupId), data),
    meta: { silent: true },
  });
}

/** 409 PROMOTE_TARGET_REQUIRED carries details.candidates when the track has several advanced courses. */
export function usePromoteGroup(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation<AdminGroup, ApiError, number | null>({
    mutationFn: (targetCourseId) => api.post<AdminGroup>(`/admin/groups/${groupId}/promote`, { target_course_id: targetCourseId }),
    onSuccess: () => invalidateGroups(queryClient, groupId),
    meta: { silent: true },
  });
}

export function useMoveMember(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation<GroupStandings, ApiError, { studentId: number; toGroupId: number }>({
    mutationFn: ({ studentId, toGroupId }) =>
      api.post<GroupStandings>(`/admin/groups/${groupId}/members/${studentId}/move`, { to_group_id: toGroupId }),
    onSuccess: (data) => {
      queryClient.setQueryData(standingsKey(groupId), data);
      // Member counts on both cards and the target group's standings changed.
      queryClient.invalidateQueries({ queryKey: ["admin", "groups"], predicate: (q) => q.queryKey[3] !== "standings" || q.queryKey[2] !== groupId });
    },
    meta: { silent: true },
  });
}
