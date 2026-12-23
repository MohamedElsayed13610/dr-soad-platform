"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  DeletePreview,
  ImportCommitResult,
  ImportPreview,
  Page,
  QuickAddInput,
  QuickAddRow,
  StudentBulkActionInput,
  StudentCreateInput,
  StudentCreateResponse,
  StudentDetail,
  StudentOverview,
  StudentRow,
  StudentUpdateInput,
} from "@/lib/types";

export interface StudentFilters {
  q?: string;
  grade?: string;
  type?: string;
  subscription?: string;
  group_id?: number;
  course_id?: number;
  active?: boolean;
  no_group?: boolean;
  sort?: string;
  page?: number;
  page_size?: number;
}

function toQuery(filters: StudentFilters): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  });
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function useStudents(filters: StudentFilters) {
  return useQuery<Page<StudentRow>>({
    queryKey: ["admin", "students", filters],
    queryFn: () => api.get<Page<StudentRow>>(`/admin/students${toQuery(filters)}`),
    placeholderData: (prev) => prev,
  });
}

export function useStudent(id: number | null) {
  return useQuery<StudentDetail>({
    queryKey: ["admin", "students", id],
    queryFn: () => api.get<StudentDetail>(`/admin/students/${id}`),
    enabled: id !== null,
  });
}

/** The admin student profile in one request. Lives under ["admin", "students"], so every student
 *  mutation here refreshes it too. */
export function useStudentOverview(id: number) {
  return useQuery<StudentOverview>({
    queryKey: ["admin", "students", id, "overview"],
    queryFn: () => api.get<StudentOverview>(`/admin/students/${id}/overview`),
  });
}

export function useDeletePreview(id: number | null) {
  return useQuery<DeletePreview>({
    queryKey: ["admin", "students", id, "delete-preview"],
    queryFn: () => api.get<DeletePreview>(`/admin/students/${id}/delete-preview`),
    enabled: id !== null,
  });
}

function invalidateStudents(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["admin", "students"] });
}

export function useCreateStudent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: StudentCreateInput) => api.post<StudentCreateResponse>("/admin/students", payload),
    onSuccess: () => invalidateStudents(queryClient),
    // The create-student form renders this error inline (StudentFormFields' `error` prop) — skip
    // the global toast so it isn't shown twice (see app/providers.tsx MutationCache).
    meta: { silent: true },
  });
}

export function useUpdateStudent(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: StudentUpdateInput) => api.patch<StudentDetail>(`/admin/students/${id}`, payload),
    onSuccess: () => invalidateStudents(queryClient),
    meta: { silent: true }, // rendered inline by StudentFormFields, same reasoning as useCreateStudent
  });
}

export function useDeleteStudent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete(`/admin/students/${id}`),
    onSuccess: () => invalidateStudents(queryClient),
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: ({ id, password }: { id: number; password?: string }) =>
      api.post<{ generated_password: string | null }>(`/admin/students/${id}/reset-password`, { password: password || null }),
  });
}

export function useBulkAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: StudentBulkActionInput) => api.post<{ affected: number }>("/admin/students/bulk", payload),
    onSuccess: () => invalidateStudents(queryClient),
  });
}

export function useImportPreview() {
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api.postForm<ImportPreview>("/admin/students/import/preview", form);
    },
    meta: { silent: true }, // rendered inline in the import page, not as a global toast
  });
}

export function useImportCommit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rows: Record<string, string | null>[]) => api.post<ImportCommitResult>("/admin/students/import/commit", { rows }),
    onSuccess: () => invalidateStudents(queryClient),
  });
}

/** «إضافة طلبة»: saves one student or a pasted list into a group (PHASE-R R6). The screen shows each
 *  row's reason inline, so no global toast. */
export function useQuickAdd() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: QuickAddInput) => api.post<{ rows: QuickAddRow[] }>("/admin/students/quick", payload),
    onSuccess: () => invalidateStudents(queryClient),
    meta: { silent: true },
  });
}

/** The pasted list's statuses (a dry run), refreshed as the text settles. */
export function useQuickCheck(groupId: number | null, students: { full_name: string; phone: string }[]) {
  return useQuery<{ rows: QuickAddRow[] }>({
    queryKey: ["admin", "students", "quick-check", groupId, students],
    queryFn: () => api.post<{ rows: QuickAddRow[] }>("/admin/students/quick", { group_id: groupId, students, dry_run: true }),
    enabled: students.length > 0,
    placeholderData: (prev) => prev,
    staleTime: 0,
  });
}
