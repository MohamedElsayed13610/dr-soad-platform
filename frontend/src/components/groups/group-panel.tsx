"use client";

import Link from "next/link";
import { Check, Pencil, Settings2, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Label } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { percentText } from "@/components/groups/group-lane-card";
import { useGroupStandings, useMoveMember, usePromoteGroup, useSetPoints } from "@/hooks/use-groups";
import { ApiError } from "@/lib/api";
import { STAGE_LABEL, TRACK_LABEL } from "@/lib/courses";
import { cn } from "@/lib/utils";
import type { GroupCard, StandingRow } from "@/lib/types";

const MAX_POINTS = 1_000_000;

function scoreTone(score: number | null): string {
  if (score === null) return "bg-neutral-soft text-neutral-fg";
  if (score >= 80) return "bg-success-soft text-success-fg";
  if (score >= 50) return "bg-warning-soft text-warning-fg";
  return "bg-danger-soft text-danger-fg";
}

function MemberRow({ row, index, groupId }: { row: StandingRow; index: number; groupId: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const setPoints = useSetPoints(groupId);
  const editing = draft !== null;

  async function save() {
    if (draft === null) return;
    const value = Number.parseInt(draft.replace(/[^0-9]/g, ""), 10);
    if (Number.isNaN(value) || value > MAX_POINTS) {
      toast.error("اكتبي رقم من 0 لحد مليون");
      return;
    }
    if (value === row.points) {
      setDraft(null);
      return;
    }
    try {
      await setPoints.mutateAsync({ studentId: row.student_id, points: value });
      setDraft(null);
      toast.success(`نقط ${row.full_name}: ${value.toLocaleString("en-US")}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "النقط ما اتحفظتش، جربي تاني");
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      void save();
    } else if (e.key === "Escape") {
      setDraft(null);
    }
  }

  const odd = index % 2 === 1;
  return (
    <div className="flex items-center gap-2.5 rounded-[14px] p-2 transition-colors hover:bg-bg">
      <span className="w-4 text-center font-num text-xs text-text-muted">{row.rank}</span>
      <Link href={`/admin/students/${row.student_id}`} className="flex min-w-0 flex-1 items-center gap-2.5 text-text">
        <span
          aria-hidden
          className={cn(
            "flex size-[34px] flex-none items-center justify-center rounded-full text-[13px] font-semibold",
            odd ? "bg-[var(--brand-200)] text-primary" : "bg-primary text-primary-fg",
          )}
        >
          {row.full_name.charAt(0)}
        </span>
        <span className="truncate text-sm">{row.full_name}</span>
      </Link>
      <span className={cn("rounded-full px-2 py-0.5 text-[11px]", scoreTone(row.score_percent))} dir="ltr" title="متوسط الامتحانات">
        {percentText(row.score_percent)}
      </span>
      {editing ? (
        <span className="flex items-center gap-1">
          <label>
            <span className="sr-only">نقط {row.full_name}</span>
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKey}
              inputMode="numeric"
              dir="ltr"
              className="h-8 w-16 rounded-[10px] border-[1.5px] border-accent bg-surface text-center font-num text-sm font-bold text-text outline-0"
            />
          </label>
          <button
            type="button"
            onClick={() => void save()}
            disabled={setPoints.isPending}
            aria-label="حفظ"
            className="flex size-8 items-center justify-center rounded-[10px] bg-accent text-on-accent disabled:opacity-60"
          >
            <Check size={16} />
          </button>
          <button type="button" onClick={() => setDraft(null)} aria-label="إلغاء" className="flex size-8 items-center justify-center rounded-[10px] text-text-muted hover:bg-surface-2">
            <X size={15} />
          </button>
        </span>
      ) : (
        <span className="flex items-center gap-1">
          <strong className="min-w-[52px] text-left font-num text-[15px] text-accent-fg">{row.points.toLocaleString("en-US")}</strong>
          <button
            type="button"
            onClick={() => setDraft(String(row.points))}
            aria-label={`تعديل نقط ${row.full_name}`}
            className="flex size-8 items-center justify-center rounded-[10px] bg-primary-soft text-primary-soft-fg transition-transform hover:-rotate-12 hover:bg-[var(--brand-200)]"
          >
            <Pencil size={15} />
          </button>
        </span>
      )}
    </div>
  );
}

function MoveDialog({
  open,
  onOpenChange,
  group,
  members,
  groups,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  group: GroupCard;
  members: StandingRow[];
  groups: GroupCard[];
}) {
  const [studentId, setStudentId] = useState("");
  const [toGroupId, setToGroupId] = useState("");
  const move = useMoveMember(group.id);
  const targets = groups.filter((g) => g.id !== group.id);

  async function submit() {
    const student = members.find((m) => String(m.student_id) === studentId);
    const target = targets.find((g) => String(g.id) === toGroupId);
    if (!student || !target) return;
    try {
      await move.mutateAsync({ studentId: student.student_id, toGroupId: target.id });
      toast.success(`${student.full_name} اتنقل لـ ${target.name} بنقطه`);
      setStudentId("");
      setToGroupId("");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "النقل ما تمش، جربي تاني");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>انقل طالب لجروب تاني</DialogTitle>
          <DialogDescription>النقط بتتنقل مع الطالب، ونتايجه بتفضل محفوظة.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>الطالب</Label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger><SelectValue placeholder="اختاري الطالب" /></SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.student_id} value={String(m.student_id)}>
                    {m.full_name} · {m.points.toLocaleString("en-US")} نقطة
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>الجروب الجديد</Label>
            <Select value={toGroupId} onValueChange={setToGroupId}>
              <SelectTrigger><SelectValue placeholder="اختاري الجروب" /></SelectTrigger>
              <SelectContent>
                {targets.map((g) => (
                  <SelectItem key={g.id} value={String(g.id)}>
                    {g.name}
                    {g.stage ? ` · ${STAGE_LABEL[g.stage]}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void submit()} disabled={!studentId || !toGroupId} loading={move.isPending}>
            انقل
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Candidate = { id: number; title: string };

/** Side panel for the picked group: numbers, members ranked by points (pencil edit), promote / move. */
export function GroupPanel({ groupId, groups }: { groupId: number; groups: GroupCard[] }) {
  const { data, isLoading, error, refetch } = useGroupStandings(groupId);
  const promote = usePromoteGroup(groupId);
  const [confirmPromote, setConfirmPromote] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);

  async function runPromote(target: number | null) {
    try {
      const updated = await promote.mutateAsync(target);
      toast.success(`${updated.name} اترقّى لـ ${updated.course_title ?? "الأدفانسد"}`);
      setConfirmPromote(false);
      setCandidates(null);
    } catch (err) {
      setConfirmPromote(false);
      if (err instanceof ApiError && err.code === "PROMOTE_TARGET_REQUIRED") {
        setCandidates((err.details.candidates as Candidate[]) ?? []);
      } else {
        toast.error(err instanceof ApiError ? err.message : "الترقية ما تمتش، جربي تاني");
      }
    }
  }

  if (error) {
    return (
      <aside className="rounded-[28px] border border-border bg-surface p-[22px]">
        <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل الجروب"} onRetry={() => refetch()} />
      </aside>
    );
  }
  if (isLoading || !data) {
    return (
      <aside className="flex flex-col gap-3 rounded-[28px] border border-border bg-surface p-[22px]">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-20 w-full" />
        {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
      </aside>
    );
  }

  const { group, members } = data;
  const advanced = group.stage === "advanced";

  return (
    <aside key={group.id} className="ds-slide rounded-[28px] border border-border bg-surface p-[22px]" aria-label={`الجروب ${group.name}`}>
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-text-muted">{group.stage ? `كورس ${STAGE_LABEL[group.stage]}` : "من غير كورس"}</div>
          <h2 className="mt-0.5 truncate text-xl font-bold">{group.name}</h2>
        </div>
        {group.track ? (
          <span className="rounded-full bg-primary-soft px-3 py-1 text-xs text-accent-fg" dir="ltr">{TRACK_LABEL[group.track]}</span>
        ) : null}
        <Link
          href={`/admin/groups/${group.id}`}
          aria-label="إعدادات الجروب"
          title="إعدادات الجروب"
          className="flex size-8 items-center justify-center rounded-[10px] text-text-muted hover:bg-surface-2 hover:text-text"
        >
          <Settings2 size={17} />
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-primary-soft p-3 text-center">
          <div className="font-num text-[22px] font-bold">{group.members_count}</div>
          <div className="text-[11px] text-text-muted">طالب</div>
        </div>
        <div className="rounded-2xl bg-success-soft p-3 text-center text-success-fg">
          <div className="font-num text-[22px] font-bold" dir="ltr">{percentText(group.attendance_percent)}</div>
          <div className="text-[11px]">حضور</div>
        </div>
        <div className="rounded-2xl bg-violet-soft p-3 text-center text-violet-fg">
          <div className="font-num text-[22px] font-bold" dir="ltr">{percentText(group.average_percent)}</div>
          <div className="text-[11px]">متوسط</div>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-1.5 text-[13px] text-text-muted">
        <span>المواعيد: {group.schedule_text || "لسه متحددتش"} · لايف على المنصة</span>
        {group.course_title ? (
          <span>
            الكورس: <bdi dir="ltr">{group.course_title}</bdi>
          </span>
        ) : null}
      </div>

      <div className="mt-[18px] flex items-center justify-between">
        <h3 className="text-[15px] font-semibold">الطلبة والنقط</h3>
        <Link href={`/admin/students/new?group=${group.id}`} className="text-[13px] text-accent">+ إضافة طالب</Link>
      </div>
      <p className="mt-0.5 text-xs text-text-muted">النقط خاصة بالجروب ده. دوسي على القلم وغيّري الرقم</p>

      <div className="mt-2 flex flex-col">
        {members.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-text-muted">لسه مفيش طلبة في الجروب ده</p>
        ) : (
          members.map((row, i) => <MemberRow key={row.student_id} row={row} index={i} groupId={group.id} />)
        )}
      </div>

      <div className="mt-4 flex flex-col gap-2">
        <Link
          href="/admin/attendance"
          className="ds-press flex h-[46px] items-center justify-center rounded-[14px] bg-primary text-sm font-semibold text-primary-fg"
        >
          حضور الجروب
        </Link>
        {advanced || !group.course_id ? (
          <button
            type="button"
            onClick={() => setMoveOpen(true)}
            disabled={members.length === 0}
            className="ds-press h-[46px] rounded-[14px] border-[1.5px] border-accent bg-surface text-sm font-semibold text-accent-fg disabled:opacity-50"
          >
            انقل طالب لجروب تاني بنقطه
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setConfirmPromote(true)}
              className="ds-press h-[46px] rounded-[14px] border-[1.5px] border-accent bg-surface text-sm font-semibold text-accent-fg"
            >
              رقّي الجروب للأدفانسد
            </button>
            {members.length > 0 ? (
              <button type="button" onClick={() => setMoveOpen(true)} className="text-[13px] text-text-muted underline-offset-4 hover:underline">
                انقل طالب لجروب تاني بنقطه
              </button>
            ) : null}
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmPromote}
        onOpenChange={setConfirmPromote}
        title={`رقّي ${group.name} للأدفانسد؟`}
        description="الجروب وطلبته هيتنقلوا لكورس الأدفانسد بتاع نفس التراك، ونتايج البيزكس بتفضل محفوظة."
        confirmLabel="رقّي الجروب"
        loading={promote.isPending}
        onConfirm={() => void runPromote(null)}
      />

      <Dialog open={candidates !== null} onOpenChange={(open) => !open && setCandidates(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>أنهي كورس أدفانسد؟</DialogTitle>
            <DialogDescription>فيه أكتر من كورس أدفانسد لنفس التراك. اختاري اللي الجروب هيتنقل له.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            {candidates?.map((c) => (
              <Button key={c.id} variant="secondary" loading={promote.isPending && promote.variables === c.id} onClick={() => void runPromote(c.id)}>
                <bdi dir="ltr">{c.title}</bdi>
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <MoveDialog open={moveOpen} onOpenChange={setMoveOpen} group={group} members={members} groups={groups} />
    </aside>
  );
}
