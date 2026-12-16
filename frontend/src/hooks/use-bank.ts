"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { CourseTrack } from "@/lib/courses";
import type { BankDifficulty, BankImportRow, BankLessons, BankQuestion, BankQuestionInput, BankSource } from "@/lib/types";

export interface BankFilters {
  track: CourseTrack;
  lessonId: number | "none" | null;
  difficulty?: BankDifficulty;
  source?: BankSource;
}

function query(f: BankFilters): string {
  const p = new URLSearchParams({ track: f.track });
  if (f.lessonId === "none") p.set("no_lesson", "true");
  else if (f.lessonId) p.set("lesson_id", String(f.lessonId));
  if (f.difficulty) p.set("difficulty", f.difficulty);
  if (f.source) p.set("source", f.source);
  return p.toString();
}

export function useBankLessons(track: CourseTrack) {
  return useQuery<BankLessons>({
    queryKey: ["admin", "bank", "lessons", track],
    queryFn: () => api.get<BankLessons>(`/admin/bank/lessons?track=${track}`),
  });
}

export function useBankQuestions(filters: BankFilters, enabled = true) {
  return useQuery<{ items: BankQuestion[]; total: number }>({
    queryKey: ["admin", "bank", "questions", filters],
    queryFn: () => api.get(`/admin/bank/questions?${query(filters)}`),
    enabled,
    placeholderData: (prev) => prev,
  });
}

function useBankMutation<TVars, TOut>(fn: (vars: TVars) => Promise<TOut>, silent = false) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "bank"] }),
    meta: silent ? { silent: true } : undefined,
  });
}

export const useCreateBankQuestion = () => useBankMutation((body: BankQuestionInput) => api.post<BankQuestion>("/admin/bank/questions", body), true);
export const useUpdateBankQuestion = () =>
  useBankMutation(({ id, body }: { id: number; body: Partial<BankQuestionInput> }) => api.patch<BankQuestion>(`/admin/bank/questions/${id}`, body), true);
export const useDeleteBankQuestion = () => useBankMutation((id: number) => api.delete<{ archived: boolean }>(`/admin/bank/questions/${id}`));
export const useBulkImages = () =>
  useBankMutation(
    (body: { lesson_id: number; difficulty: BankDifficulty; file_ids: string[]; answer_key: string }) =>
      api.post<{ created: number }>("/admin/bank/questions/bulk-images", body),
    true,
  );
export const useBankImportCommit = () =>
  useBankMutation(
    (body: { track: CourseTrack; default_lesson_id: number | null; rows: Record<string, string>[] }) =>
      api.post<{ created: number; failed: BankImportRow[] }>("/admin/bank/import/commit", body),
  );

export function useBankImportPreview() {
  return useMutation({
    mutationFn: ({ file, track, lessonId }: { file: File; track: CourseTrack; lessonId: number | null }) => {
      const form = new FormData();
      form.append("file", file);
      form.append("track", track);
      if (lessonId) form.append("default_lesson_id", String(lessonId));
      return api.postForm<{ rows: BankImportRow[]; valid: number; invalid: number }>("/admin/bank/import/preview", form);
    },
    meta: { silent: true },
  });
}

/** Uploads one question image (compressed first) and returns its file id. */
export async function uploadQuestionImage(file: File): Promise<string> {
  const { compressImageToWebp } = await import("@/lib/image-compress");
  const compressed = await compressImageToWebp(file).catch(() => file);
  const form = new FormData();
  form.append("file", compressed);
  form.append("purpose", "question_image");
  const out = await api.postForm<{ id: string }>("/admin/files", form);
  return out.id;
}
