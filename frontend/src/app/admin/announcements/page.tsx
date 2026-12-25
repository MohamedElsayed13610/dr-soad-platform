"use client";

import { Megaphone, Trash2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAnnouncements, useCreateAnnouncement, useDeleteAnnouncement, useUpdateAnnouncement } from "@/hooks/use-announcements";
import { useStageFilterOptions } from "@/components/courses/stage-select";
import { useGroups } from "@/hooks/use-groups";
import { ApiError } from "@/lib/api";
import { formatCairo } from "@/lib/cairo-time";
import { announcementTarget } from "@/lib/announcements";
import { textDir } from "@/lib/objects";
import type { AdminAnnouncementOut, AnnouncementTargetType } from "@/lib/types";

/** «الإعلانات» (PHASE-R R6): for everyone, a stage or one group. */
export default function AdminAnnouncementsPage() {
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminAnnouncementOut | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminAnnouncementOut | null>(null);
  const { data, isLoading, error, refetch } = useAnnouncements(page);
  const deleteAnnouncement = useDeleteAnnouncement();

  return (
    <div className="flex max-w-4xl flex-col gap-[18px]">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="m-0 font-display text-[40px] font-normal leading-tight">الإعلانات</h1>
          <p className="mt-1 text-[15px] text-text-muted">إعلان لكل الطلبة، أو لمرحلة، أو لجروب واحد. بيظهر عندهم في الإشعارات.</p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className="ds-press inline-flex min-h-12 items-center rounded-[15px] bg-accent px-5 text-[15px] font-semibold text-on-accent">
          + إعلان جديد
        </button>
      </div>

      {error ? (
        <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الإعلانات، جرّبي تاني"} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="flex flex-col gap-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-[20px]" />)}</div>
      ) : (data?.items.length || 0) === 0 ? (
        <EmptyState icon={Megaphone} title="لسه مفيش إعلانات" description="اكتبي أول إعلان للطلبة من «+ إعلان جديد»." />
      ) : (
        <ul className="flex flex-col gap-3">
          {data?.items.map((a, i) => (
            <li key={a.id} className="ds-rise flex items-start gap-2 rounded-[20px] border border-border bg-surface p-2 shadow-[var(--sh)]" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <button type="button" onClick={() => setEditTarget(a)} aria-label={`عدّلي الإعلان ${a.title}`} className="flex min-h-11 min-w-0 flex-1 flex-col items-start gap-1.5 rounded-[14px] p-2.5 text-start hover:bg-surface-2">
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-[17px] font-semibold"><bdi dir={textDir(a.title)}>{a.title}</bdi></strong>
                  <Badge tone={a.is_active ? "success" : "neutral"}>{a.is_active ? "ظاهر للطلبة" : "متوقف"}</Badge>
                  <Badge tone="info"><bdi dir={textDir(announcementTarget(a))}>{announcementTarget(a)}</bdi></Badge>
                </span>
                {a.body ? <span className="line-clamp-2 text-sm text-text-muted">{a.body}</span> : null}
                <span className="text-[13px] text-text-muted">{formatCairo(a.created_at)}</span>
              </button>
              <button type="button" onClick={() => setDeleteTarget(a)} aria-label={`امسحي الإعلان ${a.title}`} className="flex size-11 flex-none items-center justify-center rounded-[12px] text-danger-fg hover:bg-danger-soft">
                <Trash2 size={17} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {data ? <Pagination page={data.page} pageSize={data.page_size} total={data.total} onPageChange={setPage} /> : null}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <AnnouncementForm onDone={() => setCreateOpen(false)} />
      </Dialog>
      <Dialog open={editTarget !== null} onOpenChange={(open) => !open && setEditTarget(null)}>
        {editTarget ? <AnnouncementForm announcement={editTarget} onDone={() => setEditTarget(null)} /> : null}
      </Dialog>
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`تمسحي «${deleteTarget?.title}»؟`}
        destructive
        loading={deleteAnnouncement.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteAnnouncement.mutateAsync(deleteTarget.id);
            toast.success("اتمسح الإعلان");
            setDeleteTarget(null);
          } catch {
            // toast already shown globally
          }
        }}
        description="الإعلان هيختفي عند الطلبة ومش هيرجع."
      />
    </div>
  );
}

function AnnouncementForm({ announcement, onDone }: { announcement?: AdminAnnouncementOut; onDone: () => void }) {
  const create = useCreateAnnouncement();
  const update = useUpdateAnnouncement(announcement?.id ?? 0);
  const stageOptions = useStageFilterOptions();
  const { data: groupsPage } = useGroups();
  const [targetType, setTargetType] = useState<AnnouncementTargetType>(announcement?.target_type || "all");
  const [isActive, setIsActive] = useState(announcement?.is_active ?? true);
  const mutation = announcement ? update : create;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const payload = {
      title: String(form.get("title") || "").trim(),
      body: String(form.get("body") || "").trim(),
      target_type: targetType,
      course_id: targetType === "course" ? Number(form.get("course_id")) : null,
      group_id: targetType === "group" ? Number(form.get("group_id")) : null,
      is_active: isActive,
    };
    try {
      if (announcement) await update.mutateAsync(payload);
      else await create.mutateAsync(payload);
      toast.success(announcement ? "اتحفظ الإعلان" : "الإعلان نزل للطلبة");
      onDone();
    } catch {
      // surfaced via mutation.error below
    }
  }

  return (
    <DialogContent side="end">
      <DialogHeader>
        <DialogTitle>{announcement ? "عدّلي الإعلان" : "إعلان جديد"}</DialogTitle>
        <DialogDescription>اكتبي العنوان والكلام، واختاري مين يشوفه.</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="title">العنوان</Label>
          <Input id="title" name="title" required minLength={2} defaultValue={announcement?.title} autoFocus />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="body">الكلام</Label>
          <Textarea id="body" name="body" rows={4} defaultValue={announcement?.body} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="target_type">مين يشوفه</Label>
          <select id="target_type" value={targetType} onChange={(e) => setTargetType(e.target.value as AnnouncementTargetType)} className="h-11 rounded-[12px] border border-border bg-surface px-3 text-sm">
            <option value="all">كل الطلبة</option>
            <option value="course">مرحلة</option>
            <option value="group">جروب واحد</option>
          </select>
        </div>
        {targetType === "course" ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="course_id">المرحلة</Label>
            {/* The stage's course stays behind the scenes (SPEC §16 D1). */}
            <select id="course_id" name="course_id" required key={stageOptions.length} defaultValue={announcement?.course_id ?? ""} className="h-11 rounded-[12px] border border-border bg-surface px-3 text-sm">
              <option value="" disabled>اختاري المرحلة</option>
              {stageOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        ) : null}
        {targetType === "group" ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="group_id">الجروب</Label>
            <select id="group_id" name="group_id" required defaultValue={announcement?.group_id ?? ""} className="h-11 rounded-[12px] border border-border bg-surface px-3 text-sm">
              <option value="" disabled>اختاري الجروب</option>
              {(groupsPage?.items || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
        ) : null}
        <div className="flex items-center justify-between rounded-md bg-surface-2 px-4 py-3">
          <Label htmlFor="is_active">ظاهر للطلبة</Label>
          <Switch id="is_active" checked={isActive} onCheckedChange={setIsActive} />
        </div>
        {mutation.error ? <p className="text-body-sm text-danger-fg">{(mutation.error as ApiError).message}</p> : null}
        <Button loading={mutation.isPending}>{announcement ? "احفظي" : "انشري الإعلان"}</Button>
      </form>
    </DialogContent>
  );
}
