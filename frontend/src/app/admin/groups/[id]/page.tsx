"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, GraduationCap, LogOut, Repeat, Trash2, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { GroupExams, GroupKpis, GroupTrend, Leaderboard, LessonMatrix, NeedsPanel, SessionBars } from "@/components/groups/group-file-blocks";
import { GradeDialog, InUseDialog, MoveDialog, RemoveDialog } from "@/components/groups/group-dialogs";
import { GroupFormDialog, type GroupFormValues } from "@/components/groups/group-form-dialog";
import { FileHeader } from "@/components/objects/file-header";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { useDeleteGroup, useGroupFile, useSetPoints, useUpdateGroup } from "@/hooks/use-groups";
import { api, ApiError, saveBlob } from "@/lib/api";
import { STAGE_LABEL, STAGE_SHORT, TRACK_LABEL, stageLabel } from "@/lib/courses";
import { groupAverage, groupNote } from "@/lib/group-file";
import { studentCount } from "@/lib/groups";
import { morphName } from "@/lib/motion";
import { groupPair } from "@/lib/object-palette";
import { textDir } from "@/lib/objects";
import type { GroupFileMember } from "@/lib/types";
import { cn } from "@/lib/utils";

const heroChip = "inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-black/25 px-[15px] text-[15px] font-medium text-white";
const heroButton = "ds-press inline-flex min-h-12 items-center gap-2 rounded-[15px] px-5 font-semibold";
const quietButton = "inline-flex min-h-11 items-center gap-1.5 rounded-[12px] px-3 text-sm font-medium text-white/85 hover:bg-black/20 hover:text-white";

type Dialogs = "edit" | "delete" | "move" | "remove" | "grade" | null;

/** «ملف الجروب» (PHASE-R R6, design v2 Main `group`): one request for everything on the page. */
export default function GroupFilePage() {
  const params = useParams<{ id: string }>();
  const groupId = Number(params.id);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useGroupFile(groupId);
  const updateGroup = useUpdateGroup(groupId);
  const deleteGroup = useDeleteGroup();
  const setPoints = useSetPoints(groupId);
  const [open, setOpen] = useState<Dialogs>(null);
  const [inUse, setInUse] = useState<{ live_sessions: string[]; exams: string[] } | null>(null);
  const [downloading, setDownloading] = useState(false);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-11 w-32 rounded-[14px]" />
        <Skeleton className="h-64 w-full rounded-[30px]" />
        <Skeleton className="h-24 w-full rounded-[24px]" />
        <Skeleton className="h-72 w-full rounded-[24px]" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل ملف الجروب، جرّبي تاني"} onRetry={() => refetch()} />;

  const { detail, group } = data;
  const pair = groupPair(group.color_key);
  const average = groupAverage(data);
  const close = (o: boolean) => !o && setOpen(null);

  function save(payload: GroupFormValues) {
    updateGroup.mutate(payload, {
      onSuccess: () => {
        setOpen(null);
        toast.success("اتحفظ");
      },
    });
  }

  async function remove() {
    try {
      await deleteGroup.mutateAsync(groupId);
      toast.success(`اتمسح ${group.name}`);
      router.push("/admin/groups");
    } catch (err) {
      setOpen(null);
      if (err instanceof ApiError && err.code === "GROUP_IN_USE") setInUse(err.details as { live_sessions: string[]; exams: string[] });
    }
  }

  async function plusTen(m: GroupFileMember) {
    try {
      await setPoints.mutateAsync({ studentId: m.student_id, points: m.points + 10 });
      await queryClient.invalidateQueries({ queryKey: ["admin", "groups", groupId, "file"] });
      toast.success(`+10 لـ ${m.full_name}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش نغيّر النقط، جرّبي تاني");
    }
  }

  async function downloadReport() {
    setDownloading(true);
    try {
      const { blob, filename } = await api.getBlob(`/admin/reports/export.pdf?kind=performance&group_id=${groupId}`);
      saveBlob(blob, filename || `group-${groupId}-report.pdf`);
      toast.success("نزل تقرير الجروب PDF");
    } catch {
      toast.error("مقدرناش ننزّل التقرير، جرّبي تاني");
    } finally {
      setDownloading(false);
    }
  }

  const members = data.members;

  return (
    <div className="flex flex-col gap-4">
      <Link href="/admin/groups" className="inline-flex min-h-11 items-center self-start rounded-[14px] border border-border bg-surface px-[18px] text-[15px]">
        → الجروبات
      </Link>
      <FileHeader
        label="ملف الجروب"
        tag={group.track && group.stage ? stageLabel(group.track, group.stage) : undefined}
        pair={pair}
        title={group.name}
        morph={morphName("group", group.id)}
        aside={
          <div className="self-center px-2 text-center sm:px-6">
            <strong dir="ltr" className="block font-num text-[88px] font-bold leading-none tracking-[-4px] sm:text-[132px] sm:tracking-[-5px]">
              {average == null ? "–" : `${average}%`}
            </strong>
            <span className="font-display text-[26px]">{average == null ? "لسه من غير نتايج" : group.stage ? `متوسط الجروب في ${STAGE_LABEL[group.stage]}` : "متوسط الجروب"}</span>
          </div>
        }
      >
        <div className="flex flex-wrap gap-2">
          <span className={heroChip}>
            <CalendarClock size={17} aria-hidden /> {group.schedule_text || "لسه من غير ميعاد"}
          </span>
          {group.track && group.stage ? (
            <span className={heroChip}>
              بيدرسوا <bdi dir="ltr">{TRACK_LABEL[group.track]}</bdi> {STAGE_SHORT[group.stage]}
            </span>
          ) : (
            <span className={heroChip}>من غير مرحلة</span>
          )}
          <span className={heroChip}>
            <UsersRound size={17} aria-hidden /> {studentCount(members.length)}
          </span>
        </div>
        {detail.description ? <p className="mt-3 text-[15px] text-white/85">{detail.description}</p> : null}
        <p className="mt-4 border-t-2 border-dashed border-white/50 pt-3.5 font-hand text-[19px] font-semibold leading-[1.75]">{groupNote(data)}</p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link href="/admin/attendance" className={cn(heroButton, "bg-white text-[#210A28]")}>
            حضور الجروب
          </Link>
          <Link href={`/admin/students/new?group=${group.id}`} className={cn(heroButton, "bg-black/30")}>
            + ضيفي طلبة
          </Link>
          <button type="button" onClick={downloadReport} disabled={downloading} className={cn(heroButton, "border-2 border-white/75 disabled:opacity-60")}>
            ابعتي تقرير الجروب
          </button>
          <button type="button" onClick={() => { updateGroup.reset(); setOpen("edit"); }} className={cn(heroButton, "border-2 border-white/75")}>
            عدّلي الجروب
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" onClick={() => setOpen("move")} disabled={!members.length} className={cn(quietButton, "disabled:opacity-50")}>
            <Repeat size={15} aria-hidden /> انقلي طالب لجروب تاني
          </button>
          <button type="button" onClick={() => setOpen("remove")} disabled={!members.length} className={cn(quietButton, "disabled:opacity-50")}>
            <LogOut size={15} aria-hidden /> شيلي طالب من الجروب
          </button>
          <button type="button" onClick={() => setOpen("grade")} className={quietButton}>
            <GraduationCap size={15} aria-hidden /> ضيفي صف كامل
          </button>
          <button type="button" onClick={() => setOpen("delete")} className={quietButton}>
            <Trash2 size={15} aria-hidden /> امسحي الجروب
          </button>
        </div>
      </FileHeader>

      {members.length ? (
        <>
          <GroupKpis file={data} />
          <div className="flex flex-wrap items-start gap-4">
            <Leaderboard file={data} pair={pair} onPlus={(m) => void plusTen(m)} busy={setPoints.isPending} />
            <NeedsPanel file={data} />
          </div>
          <div className="flex flex-wrap items-start gap-4">
            <GroupTrend file={data} />
            <SessionBars file={data} pair={pair} />
          </div>
          <LessonMatrix file={data} />
          <GroupExams file={data} />
        </>
      ) : (
        <Panel title="ليدر بورد الجروب">
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <p className="font-hand text-xl font-semibold text-text-muted">الجروب لسه فاضي، ضيفي أول طالب</p>
            <Link href={`/admin/students/new?group=${group.id}`} className="ds-press inline-flex min-h-12 items-center rounded-[15px] bg-accent px-5 font-semibold text-on-accent">
              إضافة طلبة
            </Link>
          </div>
        </Panel>
      )}

      <Panel title="الدروس اللي الجروب شايفها" aside="بتتحدد من مرحلة الجروب، وتتغيّر من «عدّلي الجروب»">
        {detail.courses.length ? (
          <ul className="flex flex-wrap gap-2">
            {detail.courses.map((c) => (
              <li key={c.id} className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-surface-2 px-3.5 text-sm">
                <bdi dir={textDir(c.title)}>{c.title}</bdi>
                <span className="text-[13px] text-text-muted">{c.is_review ? "مراجعة" : "دروس المرحلة"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">اختاري مرحلة للجروب عشان الطلبة يشوفوا دروسها.</p>
        )}
      </Panel>

      <GroupFormDialog
        key={open === "edit" ? "edit-open" : "edit-closed"}
        open={open === "edit"}
        onOpenChange={close}
        title="عدّلي الجروب"
        submitLabel="احفظي"
        initial={{ name: detail.name, track: detail.track, stage: detail.stage, schedule_text: detail.schedule_text, color_key: detail.color_key }}
        pending={updateGroup.isPending}
        error={updateGroup.error}
        onSubmit={save}
      />
      <ConfirmDialog
        open={open === "delete"}
        onOpenChange={close}
        title={`تمسحي ${group.name}؟`}
        destructive
        loading={deleteGroup.isPending}
        onConfirm={() => void remove()}
        description="هيتمسح الجروب ونقط طلبته فيه. الطلبة نفسهم ونتايجهم بيفضلوا زي ما هم."
      />
      {open === "move" ? <MoveDialog groupId={groupId} members={members} onOpenChange={close} /> : null}
      {open === "remove" ? <RemoveDialog groupId={groupId} members={members} onOpenChange={close} /> : null}
      {open === "grade" ? <GradeDialog groupId={groupId} onOpenChange={close} /> : null}
      {inUse ? <InUseDialog info={inUse} onOpenChange={(o) => !o && setInUse(null)} /> : null}
    </div>
  );
}
