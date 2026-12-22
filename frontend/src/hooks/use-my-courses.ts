"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { LessonDetail, LessonWatch, MyLessons, Playback } from "@/lib/types";

/** «الدروس»: the notebooks of her stage, and «مراجعة» for an Advanced student (design v2 Lessons). */
export function useMyLessons() {
  return useQuery<MyLessons>({
    queryKey: ["me", "lessons"],
    queryFn: () => api.get<MyLessons>("/me/lessons"),
  });
}

export function useMyLessonDetail(id: number | null) {
  return useQuery<LessonDetail>({
    queryKey: ["me", "lessons", id],
    queryFn: () => api.get<LessonDetail>(`/me/lessons/${id}`),
    enabled: id !== null,
  });
}

/**
 * The source of our own player for a Zoom recording: a signed link to the backend stream, for this
 * student and this lesson, valid a few hours (api/v1/zoom_stream.py). Fetched once per page; it is
 * never refetched while the video plays (a new src would restart it), only when it fails.
 */
export function usePlayback(lessonId: number, enabled: boolean) {
  return useQuery<Playback>({
    queryKey: ["me", "lessons", lessonId, "playback"],
    queryFn: () => api.get<Playback>(`/me/lessons/${lessonId}/playback`),
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export interface WatchPing {
  position_s: number;
  duration_s?: number | null;
}

/** The player's heartbeat: the server decides what she watched (services/lesson_watch.py). */
export function useWatchPing(lessonId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ping: WatchPing) => api.post<LessonWatch>(`/me/lessons/${lessonId}/watch`, ping),
    onSuccess: (watch) => {
      const paid = watch.points_awarded ?? 0;
      queryClient.setQueryData<LessonDetail>(["me", "lessons", lessonId], (old) => (old ? { ...old, watch, paid: paid > 0 ? paid : old.paid } : old));
      if (watch.completed_now) {
        queryClient.invalidateQueries({ queryKey: ["me", "lessons"], exact: true });
        queryClient.invalidateQueries({ queryKey: ["me", "dashboard"] });
        queryClient.invalidateQueries({ queryKey: ["me", "points"] });
      }
    },
  });
}

/** The last heartbeat when she leaves the page (tab closed, navigation): keepalive, no answer read. */
export function sendLastPing(lessonId: number, ping: WatchPing) {
  api.beacon(`/me/lessons/${lessonId}/watch`, ping);
}
