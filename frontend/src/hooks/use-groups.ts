"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import type { CourseStage, CourseTrack } from "@/lib/courses";
import type { AdminGroup, GroupFile, GroupStandings, GroupsBoard, Page, StudentRow } from "@/lib/types";

/** SPEC §16 D3: a group carries a track + stage, never a course. */
export type GroupPayload = { name: string; description?: string; track?: CourseTrack; stage?: CourseStage; schedule_text?: string; color_key?: number };

/** One of the four stages (admin الدروس tabs). `course_id` is null while the stage is duplicated. */
export type Stage = {
  track: CourseTrack;
  stage: CourseStage;
  label: string;
  course_id: number | null;
  lessons_count: number;
  duplicated: { id: number; title: string }[];
};

export function useStages() {
  return useQuery<Stage[]>({
    queryKey: ["admin", "stages"],
    queryFn: () => api.get<Stage[]>("/admin/groups/stages"),
    staleTime: 5 * 60_000,
  });
}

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

/** «ملف الجروب» in one request (PHASE-R R6). Under ["admin", "groups", id], so every group mutation refreshes it. */
export function useGroupFile(id: number) {
  return useQuery<GroupFile>({
    queryKey: ["admin", "groups", id, "file"],
    queryFn: () => api.get<GroupFile>(`/admin/groups/${id}/file`),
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

export type MoveTarget = { group_id: number } | { new_group: { name: string; track: CourseTrack; stage: CourseStage; schedule_text: string; color_key?: number } };

/** SPEC §16 D4 "انقليهم لجروب جديد": the students move with their points. */
export function useMoveStudents() {
  const queryClient = useQueryClient();
  return useMutation<{ group: AdminGroup; moved: number }, ApiError, { studentIds: number[]; target: MoveTarget }>({
    mutationFn: ({ studentIds, target }) => api.post("/admin/groups/move-students", { student_ids: studentIds, target }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "groups"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "students"] });
    },
    // The new-group dialog shows the error itself.
    meta: { silent: true },
  });
}
