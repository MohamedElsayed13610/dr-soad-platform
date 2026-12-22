"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  AdminExamDetail,
  AdminExamRow,
  AnswerKeyApplyIn,
  AnswerKeyPreview,
  BasicExamInput,
  Blueprint,
  ExamDeletePreview,
  ExamIn,
  ExamPatch,
  LessonRange,
  MockExamInput,
  Page,
  QuestionPatch,
  SaveToBankOut,
  TextQuestionIn,
} from "@/lib/types";

export interface ExamFilters {
  q?: string;
  course_id?: number;
  state?: string;
  page?: number;
  page_size?: number;
}

function toQuery(filters: ExamFilters): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  });
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function useExams(filters: ExamFilters = {}, enabled = true) {
  return useQuery<Page<AdminExamRow>>({
    queryKey: ["admin", "exams", filters],
    queryFn: () => api.get<Page<AdminExamRow>>(`/admin/exams${toQuery(filters)}`),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function useExam(id: number | null) {
  return useQuery<AdminExamDetail>({
    queryKey: ["admin", "exams", id],
    queryFn: () => api.get<AdminExamDetail>(`/admin/exams/${id}`),
    enabled: id !== null,
  });
}

export function useExamDeletePreview(id: number | null) {
  return useQuery<ExamDeletePreview>({
    queryKey: ["admin", "exams", id, "delete-preview"],
    queryFn: () => api.get<ExamDeletePreview>(`/admin/exams/${id}/delete-preview`),
    enabled: id !== null,
  });
}

function invalidateList(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["admin", "exams"] });
}

function useExamTreeMutation<TArgs>(examId: number, fn: (args: TArgs) => Promise<AdminExamDetail>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "exams", examId], data);
      invalidateList(queryClient);
    },
  });
}

export function useCreateExam() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ExamIn) => api.post<AdminExamDetail>("/admin/exams", payload),
    onSuccess: () => invalidateList(queryClient),
    meta: { silent: true },
  });
}

export function useUpdateExam(examId: number) {
  return useExamTreeMutation(examId, (payload: ExamPatch) => api.patch<AdminExamDetail>(`/admin/exams/${examId}`, payload));
}

export function useDeleteExam() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete(`/admin/exams/${id}`),
    onSuccess: () => invalidateList(queryClient),
  });
}

export function usePublishExam(examId: number) {
  return useExamTreeMutation(examId, () => api.post<AdminExamDetail>(`/admin/exams/${examId}/publish`));
}

export function useUnpublishExam(examId: number) {
  return useExamTreeMutation(examId, () => api.post<AdminExamDetail>(`/admin/exams/${examId}/unpublish`));
}

export function useAddTextQuestion(examId: number) {
  return useExamTreeMutation(examId, (payload: TextQuestionIn) => api.post<AdminExamDetail>(`/admin/exams/${examId}/questions`, payload));
}

export function useReorderQuestions(examId: number) {
  return useExamTreeMutation(examId, (ids: number[]) => api.put<AdminExamDetail>(`/admin/exams/${examId}/questions/order`, { ids }));
}

export function useUpdateQuestion(examId: number) {
  return useExamTreeMutation(examId, ({ id, ...payload }: { id: number } & QuestionPatch) => api.patch<AdminExamDetail>(`/admin/questions/${id}`, payload));
}

export function useDeleteQuestion(examId: number) {
  return useExamTreeMutation(examId, (id: number) => api.delete<AdminExamDetail>(`/admin/questions/${id}`));
}

export interface UploadQuestionImagesArgs {
  files: File[];
  topic: string;
  difficulty: string;
  points: number;
}

export function useUploadQuestionImages(examId: number) {
  return useExamTreeMutation(examId, ({ files, topic, difficulty, points }: UploadQuestionImagesArgs) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    form.append("topic", topic);
    form.append("difficulty", difficulty);
    form.append("points", String(points));
    return api.postForm<AdminExamDetail>(`/admin/exams/${examId}/question-images`, form);
  });
}

export function usePreviewAnswerKey(examId: number) {
  return useMutation({
    mutationFn: (answers: string) => api.post<AnswerKeyPreview>(`/admin/exams/${examId}/answer-key/preview`, { answers }),
  });
}

export function useApplyAnswerKey(examId: number) {
  return useExamTreeMutation(examId, (payload: AnswerKeyApplyIn) => api.post<AdminExamDetail>(`/admin/exams/${examId}/answer-key`, payload));
}

// --- P3: Basics builder (SPEC §6.1) ---

/** Step 1: saves a draft and draws its questions from the bank. */
export function useBuildBasicExam() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: BasicExamInput) => api.post<AdminExamDetail>("/admin/exams/basic", payload),
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "exams", data.id], data);
      invalidateList(queryClient);
      queryClient.invalidateQueries({ queryKey: ["admin", "bank"] });
    },
    meta: { silent: true },
  });
}

/** Back to step 1 with new percentages: every question is drawn again. */
export function useRedrawExam(examId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (blueprint: Blueprint) => api.put<AdminExamDetail>(`/admin/exams/${examId}/blueprint`, blueprint),
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "exams", examId], data);
      invalidateList(queryClient);
      queryClient.invalidateQueries({ queryKey: ["admin", "bank"] });
    },
    meta: { silent: true },
  });
}

/** Preview step: swap one question for another of the same lesson. */
export function useReplaceQuestion(examId: number) {
  return useExamTreeMutation(examId, (questionId: number) => api.post<AdminExamDetail>(`/admin/exams/${examId}/questions/${questionId}/replace`));
}


// --- P4: mock exams (SPEC §6.2) ---

/** Step 1: an empty mock from a template; the questions come in step 2. */
export function useCreateMock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: MockExamInput) => api.post<AdminExamDetail>("/admin/exams/mock", payload),
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "exams", data.id], data);
      invalidateList(queryClient);
    },
  });
}

/** "Q1–Q5 → lesson X". */
export function useTagLessons(examId: number) {
  return useExamTreeMutation(examId, (ranges: LessonRange[]) => api.put<AdminExamDetail>(`/admin/exams/${examId}/lessons`, { ranges }));
}

/** "احفظ في البنك". */
export function useSaveMockToBank(examId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<SaveToBankOut>(`/admin/exams/${examId}/save-to-bank`),
    onSuccess: (out) => {
      queryClient.setQueryData(["admin", "exams", examId], out.exam);
      queryClient.invalidateQueries({ queryKey: ["admin", "bank"] });
    },
  });
}
