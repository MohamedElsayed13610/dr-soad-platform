"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { reportQuery, type ExamResults, type GroupAttendance, type GroupPerformance, type ParentReports, type Subscriptions } from "@/lib/reports";

/** Reports screen (design Admin-Reports): only the open report type fetches. */
export function useGroupPerformance(groupId: number | null, month: string, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "reports", "performance", groupId, month],
    queryFn: () => api.get<GroupPerformance>(`/admin/reports/group-performance${reportQuery({ group_id: groupId, month })}`),
    enabled: enabled && groupId !== null,
  });
}

export function useGroupAttendance(groupId: number | null, month: string, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "reports", "attendance", groupId, month],
    queryFn: () => api.get<GroupAttendance>(`/admin/reports/group-attendance${reportQuery({ group_id: groupId, month })}`),
    enabled: enabled && groupId !== null,
  });
}

export function useExamResults(examId: number | null, groupId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "reports", "exam", examId, groupId],
    queryFn: () => api.get<ExamResults>(`/admin/reports/exam-results${reportQuery({ exam_id: examId, group_id: groupId })}`),
    enabled: enabled && examId !== null,
  });
}

export function useSubscriptionsReport(month: string, groupId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "reports", "subscriptions", month, groupId],
    queryFn: () => api.get<Subscriptions>(`/admin/reports/subscriptions${reportQuery({ month, group_id: groupId })}`),
    enabled,
  });
}

export function useParentReports(groupId: number | null, month: string, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "reports", "parents", groupId, month],
    queryFn: () => api.get<ParentReports>(`/admin/reports/parent-reports${reportQuery({ group_id: groupId, month })}`),
    enabled: enabled && groupId !== null,
  });
}
