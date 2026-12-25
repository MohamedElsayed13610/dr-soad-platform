"use client";

import Link from "next/link";
import { Calendar, ClipboardList, Plus, Radio, Trash2, Video } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StageSelect, useStageFilterOptions } from "@/components/courses/stage-select";
import { parseStageKey, stageLabel } from "@/lib/courses";
import { textDir } from "@/lib/objects";
import { useGroups } from "@/hooks/use-groups";
import { useCreateLiveSession, useDeleteLiveSession, useLiveSessions, useUpdateLiveSession, type LiveSessionFilters } from "@/hooks/use-live-sessions";
import { ApiError } from "@/lib/api";
import type { AdminLiveSession } from "@/lib/types";
import { formatCairo } from "@/lib/cairo-time";

const ALL = "__all__";
const STATUS_LABEL: Record<string, string> = { upcoming: "جاية", live: "شغّالة دلوقتي", ended: "خلصت" };

/** «EST · بيزكس · G1» — the stage, never the course's name (PHASE-R R6). */
function sessionAudience(session: AdminLiveSession): string {
  const stage = session.track && session.stage ? stageLabel(session.track, session.stage) : session.course_title;
  return session.group_name ? `${stage} · ${session.group_name}` : stage;
}

function statusOf(session: AdminLiveSession): "upcoming" | "live" | "ended" {
  const now = Date.now();
  const starts = new Date(session.starts_at).getTime();
  const ends = new Date(session.ends_at).getTime();
  if (now < starts) return "upcoming";
  if (now > ends) return "ended";
  return "live";
}

function toLocalInput(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Hoisted to module scope (not nested inside AdminLivePage): a component defined inside another
// component's render body gets a new identity every render, so React would remount it — and the
// hooks it calls (useCreateLiveSession/useUpdateLiveSession) would violate the rules of hooks by
// having an inconsistent call history across renders.
function SessionFormContent({ mode, initial, onDone }: { mode: "create" | "edit"; initial?: AdminLiveSession; onDone: () => void }) {
  const { data: groupsPage } = useGroups();
  const createSession = useCreateLiveSession();
  const updateSession = useUpdateLiveSession(initial?.id ?? 0);
  const mutation = mode === "create" ? createSession : updateSession;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const groupValue = String(form.get("group_id") || "");
    const payload = {
      title: String(form.get("title") || "").trim(),
      description: String(form.get("description") || "").trim(),
      ...parseStageKey(String(form.get("stage_key") || "")),
      group_id: groupValue ? Number(groupValue) : null,
      provider: String(form.get("provider") || "Zoom").trim(),
      join_url: String(form.get("join_url") || "").trim(),
      starts_at: new Date(String(form.get("starts_at"))).toISOString(),
      ends_at: new Date(String(form.get("ends_at"))).toISOString(),
      recording_url: String(form.get("recording_url") || "").trim() || null,
    };
    try {
      await mutation.mutateAsync(payload);
      toast.success(mode === "create" ? "الحصة اتعملت" : "اتحفظت التعديلات");
      onDone();
    } catch {
      // surfaced via mutation.error below
    }
  }

  return (
    <DialogContent side="end">
      <DialogHeader>
        <DialogTitle>{mode === "create" ? "حصة لايف جديدة" : `عدّلي ${initial?.title}`}</DialogTitle>
        <DialogDescription>اختاري مرحلة الحصة، ولو عايزة جروب واحد بس من المرحلة دي.</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="title">عنوان الحصة</Label>
          <Input id="title" name="title" required minLength={2} defaultValue={initial?.title} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="stage_key">المرحلة</Label>
          <StageSelect currentCourseId={initial?.course_id} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group_id">جروب واحد (لو عايزة)</Label>
          <select id="group_id" name="group_id" defaultValue={initial?.group_id || ""} className="h-11 rounded-[12px] border border-border bg-surface px-3 text-sm">
            <option value="">كل طلبة المرحلة</option>
            {(groupsPage?.items || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="starts_at">تبدأ امتى</Label>
            <Input id="starts_at" name="starts_at" type="datetime-local" required defaultValue={toLocalInput(initial?.starts_at)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ends_at">تخلص امتى</Label>
            <Input id="ends_at" name="ends_at" type="datetime-local" required defaultValue={toLocalInput(initial?.ends_at)} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="provider">المنصة</Label>
            <Input id="provider" name="provider" defaultValue={initial?.provider || "Zoom"} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="join_url">لينك الدخول</Label>
            <Input id="join_url" name="join_url" dir="ltr" required defaultValue={initial?.join_url} placeholder="https://zoom.us/j/..." />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="recording_url">لينك التسجيل (بعد ما الحصة تخلص)</Label>
          <Input id="recording_url" name="recording_url" dir="ltr" defaultValue={initial?.recording_url || ""} placeholder="https://youtube.com/..." />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="description">وصف (لو عايزة)</Label>
          <Textarea id="description" name="description" rows={2} defaultValue={initial?.description} />
        </div>
        {mutation.error ? <p className="text-body-sm text-danger-fg">{(mutation.error as ApiError).message}</p> : null}
        <Button loading={mutation.isPending}>{mode === "create" ? "اعملي الحصة" : "احفظي"}</Button>
      </form>
    </DialogContent>
  );
}

export default function AdminLivePage() {
  const [filters, setFilters] = useState<LiveSessionFilters>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminLiveSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminLiveSession | null>(null);

  const { data: sessions, isLoading, error, refetch } = useLiveSessions(filters);
  const stageOptions = useStageFilterOptions();
  const deleteSession = useDeleteLiveSession();

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deleteSession.mutateAsync(deleteTarget.id);
      toast.success(`اتمسحت ${deleteTarget.title}`);
      setDeleteTarget(null);
    } catch {
      // toast already shown globally
    }
  }

  return (
    <div className="ds-admin-page">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="m-0 font-display text-[40px] font-normal leading-tight">الحصص اللايف</h1>
          <p className="mt-1 text-[15px] text-text-muted">اعملي حصة لمرحلة، أو لجروب واحد بس منها.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" asChild className="min-h-12"><Link href="/admin/attendance"><ClipboardList size={17} /> شاشة الحضور</Link></Button>
          <Button onClick={() => setCreateOpen(true)} className="min-h-12"><Plus size={17} /> حصة جديدة</Button>
        </div>
      </header>

      <section className="mt-6 flex flex-wrap items-center gap-3">
        <Select value={filters.status || ALL} onValueChange={(v) => setFilters((f) => ({ ...f, status: v === ALL ? undefined : v }))}>
          <SelectTrigger className="w-40" aria-label="الحالة"><SelectValue placeholder="الحالة" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>كل الحالات</SelectItem>
            <SelectItem value="upcoming">جاية</SelectItem>
            <SelectItem value="live">شغّالة دلوقتي</SelectItem>
            <SelectItem value="ended">خلصت</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.course_id ? String(filters.course_id) : ALL} onValueChange={(v) => setFilters((f) => ({ ...f, course_id: v === ALL ? undefined : Number(v) }))}>
          <SelectTrigger className="w-48" aria-label="المرحلة"><SelectValue placeholder="المرحلة" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>كل المراحل</SelectItem>
            {stageOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </section>

      <section className="mt-6">
        {error ? (
          <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الحصص، جرّبي تاني"} onRetry={() => refetch()} />
        ) : isLoading ? (
          <div className="flex flex-col gap-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
        ) : (sessions?.length || 0) === 0 ? (
          <EmptyState icon={Radio} title="لسه مفيش حصص" description="اعملي أول حصة لايف." action={<Button onClick={() => setCreateOpen(true)}><Plus size={16} /> حصة جديدة</Button>} />
        ) : (
          <div className="flex flex-col gap-2">
            {sessions?.map((session) => {
              const status = statusOf(session);
              return (
                <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-border bg-surface p-4 shadow-[var(--sh)]">
                  <div className="min-w-0 flex-[1_1_260px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-h3"><bdi dir={textDir(session.title)}>{session.title}</bdi></h3>
                      <Badge tone={status === "live" ? "danger" : status === "upcoming" ? "info" : "neutral"}>{STATUS_LABEL[status]}</Badge>
                      {!session.is_active ? <Badge tone="neutral">معطّلة</Badge> : null}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-text-muted">
                      <span className="flex items-center gap-1"><Video size={13} aria-hidden /> <bdi dir="auto">{sessionAudience(session)}</bdi></span>
                      <span className="flex items-center gap-1"><Calendar size={13} aria-hidden /> {formatCairo(session.starts_at)}</span>
                    </p>
                    <p className="mt-1 text-caption text-text-muted">
                      {session.audience_count} طالب · حاضر {session.attendance.present} · متأخر {session.attendance.late} · غائب {session.attendance.absent}
                      {/* Foundation rule 1.3.10: the parts add up to the students. */}
                      {session.attendance.excused ? ` · بعذر ${session.attendance.excused}` : ""}
                      {session.attendance.unmarked ? ` · لسه ما اتسجلش ${session.attendance.unmarked}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" asChild><Link href={`/admin/attendance/${session.id}`}>الحضور</Link></Button>
                    <Button variant="secondary" onClick={() => setEditTarget(session)}>عدّلي</Button>
                    <Button variant="ghost" size="icon" aria-label={`امسحي ${session.title}`} onClick={() => setDeleteTarget(session)}><Trash2 size={16} className="text-danger-fg" /></Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <SessionFormContent mode="create" onDone={() => setCreateOpen(false)} />
      </Dialog>

      <Dialog open={!!editTarget} onOpenChange={(open) => !open && setEditTarget(null)}>
        {editTarget ? <SessionFormContent mode="edit" initial={editTarget} onDone={() => setEditTarget(null)} /> : null}
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`تمسحي ${deleteTarget?.title || ""}؟`}
        destructive
        loading={deleteSession.isPending}
        onConfirm={handleDelete}
        description="حضور الحصة دي هيتمسح معاها، ومش هيرجع."
      />
    </div>
  );
}
