"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ZoomRecording, ZoomStatus } from "@/lib/types";

/** «Zoom متوصل / مش متوصل» on الإعدادات (the server's ZOOM_* values; never shown). */
export function useZoomStatus() {
  return useQuery<ZoomStatus>({
    queryKey: ["admin", "zoom", "status"],
    queryFn: () => api.get<ZoomStatus>("/admin/zoom/status"),
  });
}

export function useZoomTest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ZoomStatus>("/admin/zoom/test"),
    onSuccess: (data) => queryClient.setQueryData(["admin", "zoom", "status"], data),
  });
}

export interface ZoomRecordingsFilter {
  from: string;
  to: string;
  q: string;
}

/** The picker's list of cloud recordings (topic, date, duration), newest first. */
export function useZoomRecordings(filter: ZoomRecordingsFilter, enabled: boolean) {
  const params = new URLSearchParams();
  if (filter.from) params.set("from", filter.from);
  if (filter.to) params.set("to", filter.to);
  if (filter.q.trim()) params.set("q", filter.q.trim());
  const qs = params.toString();
  return useQuery<ZoomRecording[]>({
    queryKey: ["admin", "zoom", "recordings", filter.from, filter.to, filter.q.trim()],
    queryFn: () => api.get<ZoomRecording[]>(`/admin/zoom/recordings${qs ? `?${qs}` : ""}`),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** A pasted Zoom share / play link → its recording (404 ZOOM_NO_MATCH when Zoom has none). */
export function useZoomMatch() {
  return useMutation({
    mutationFn: (url: string) => api.post<ZoomRecording>("/admin/zoom/match", { url }),
    meta: { silent: true }, // the video field says what happened, under the link
  });
}
