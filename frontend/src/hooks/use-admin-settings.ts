"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  AcademySettingsOut,
  AcademySettingsUpdate,
  AdminAccountCreate,
  AdminAccountOut,
  AdminAccountUpdate,
  AdminResetPasswordRequest,
  AppearanceUpdate,
  AuditLogRow,
  Page,
} from "@/lib/types";

export function useAcademySettings() {
  return useQuery<AcademySettingsOut>({
    queryKey: ["admin", "settings"],
    queryFn: () => api.get<AcademySettingsOut>("/admin/settings"),
  });
}

export function useUpdateAcademySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AcademySettingsUpdate) => api.put<AcademySettingsOut>("/admin/settings", payload),
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "settings"], data);
      queryClient.invalidateQueries({ queryKey: ["public", "branding"] });
    },
  });
}

/** Theme + logo, primary admin only (SPEC §2). Refreshes /public/branding so BrandingEffect
 * re-applies the theme everywhere right after saving. */
export function useUpdateAppearance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AppearanceUpdate) => api.put<AcademySettingsOut>("/admin/settings/appearance", payload),
    onSuccess: (data) => {
      queryClient.setQueryData(["admin", "settings"], data);
      queryClient.invalidateQueries({ queryKey: ["public", "branding"] });
    },
  });
}

export function useAdminAccounts() {
  return useQuery<AdminAccountOut[]>({
    queryKey: ["admin", "admins"],
    queryFn: () => api.get<AdminAccountOut[]>("/admin/admins"),
  });
}

export function useCreateAdminAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AdminAccountCreate) => api.post<AdminAccountOut>("/admin/admins", payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "admins"] }),
  });
}

export function useUpdateAdminAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: AdminAccountUpdate }) => api.patch<AdminAccountOut>(`/admin/admins/${id}`, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "admins"] }),
  });
}

export function useDeleteAdminAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/admin/admins/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "admins"] }),
  });
}

export function useResetAdminPassword() {
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: AdminResetPasswordRequest }) => api.post<void>(`/admin/admins/${id}/reset-password`, payload),
  });
}

export function useAuditLog(page: number = 1, pageSize: number = 25) {
  return useQuery<Page<AuditLogRow>>({
    queryKey: ["admin", "audit-log", page],
    queryFn: () => api.get<Page<AuditLogRow>>(`/admin/audit-log?page=${page}&page_size=${pageSize}`),
    placeholderData: (prev) => prev,
  });
}
