"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AdminCourseDetail, FileOut, ZoomPick } from "@/lib/types";

export function useCourse(id: number | null) {
  return useQuery<AdminCourseDetail>({
    queryKey: ["admin", "courses", id],
    queryFn: () => api.get<AdminCourseDetail>(`/admin/courses/${id}`),
    enabled: id !== null,
  });
}

function invalidate(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["admin", "courses"] });
  queryClient.invalidateQueries({ queryKey: ["admin", "stages"] }); // lesson counts on the الدروس tabs
}

function useCourseTreeMutation<TArgs>(id: number, fn: (args: TArgs) => Promise<AdminCourseDetail>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "courses", id], data);
      invalidate(queryClient);
    },
  });
}

export function useAddSection(courseId: number) {
  return useCourseTreeMutation(courseId, (title: string) => api.post<AdminCourseDetail>(`/admin/courses/${courseId}/sections`, { title }));
}
export function useUpdateSection(courseId: number) {
  return useCourseTreeMutation(courseId, ({ id, title }: { id: number; title: string }) => api.patch<AdminCourseDetail>(`/admin/sections/${id}`, { title }));
}
export function useDeleteSection(courseId: number) {
  return useCourseTreeMutation(courseId, (id: number) => api.delete<AdminCourseDetail>(`/admin/sections/${id}`));
}
export function useReorderSections(courseId: number) {
  return useCourseTreeMutation(courseId, (ids: number[]) => api.put<AdminCourseDetail>(`/admin/courses/${courseId}/sections/order`, { ids }));
}

export function useAddLesson(courseId: number) {
  return useCourseTreeMutation(courseId, ({ sectionId, ...payload }: { sectionId: number; title: string; description?: string; duration_minutes?: number; recording_url?: string | null; zoom?: ZoomPick | null; is_preview?: boolean }) =>
    api.post<AdminCourseDetail>(`/admin/sections/${sectionId}/lessons`, payload));
}
export function useUpdateLesson(courseId: number) {
  return useCourseTreeMutation(courseId, ({ id, ...payload }: { id: number; title?: string; description?: string; duration_minutes?: number; recording_url?: string | null; zoom?: ZoomPick | null; is_preview?: boolean }) =>
    api.patch<AdminCourseDetail>(`/admin/lessons/${id}`, payload));
}
export function useDeleteLesson(courseId: number) {
  return useCourseTreeMutation(courseId, (id: number) => api.delete<AdminCourseDetail>(`/admin/lessons/${id}`));
}
export function useReorderLessons(courseId: number) {
  return useCourseTreeMutation(courseId, ({ sectionId, ids }: { sectionId: number; ids: number[] }) => api.put<AdminCourseDetail>(`/admin/sections/${sectionId}/lessons/order`, { ids }));
}

export function useAddMaterial(courseId: number) {
  return useCourseTreeMutation(courseId, ({ lessonId, ...payload }: { lessonId: number; title: string; material_type: string; url?: string | null; file_id?: string | null; is_downloadable?: boolean }) =>
    api.post<AdminCourseDetail>(`/admin/lessons/${lessonId}/materials`, payload));
}
export function useDeleteMaterial(courseId: number) {
  return useCourseTreeMutation(courseId, (id: number) => api.delete<AdminCourseDetail>(`/admin/materials/${id}`));
}

export function useUploadFile() {
  return useMutation({
    mutationFn: ({ file, purpose }: { file: File; purpose: string }) => {
      const form = new FormData();
      form.append("file", file);
      form.append("purpose", purpose);
      return api.postForm<FileOut>("/admin/files", form);
    },
  });
}
