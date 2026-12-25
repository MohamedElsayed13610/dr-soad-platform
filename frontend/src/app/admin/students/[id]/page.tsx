"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, MapPin, MessageCircle, Phone, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FileHeader } from "@/components/objects/file-header";
import { AccessCard, NotesCard } from "@/components/students/profile-cards";
import { Activity, AnswersSplit, AttendanceStrip, FileKpis, LessonLevels, PointsBlock, ResultsTable, ScoreAgainstGroup } from "@/components/students/file-blocks";
import { StudentPointsHistory } from "@/components/points/points-history";
import { PortalChip } from "@/components/students/parent-portal";
import { StudentFormDrawer } from "@/components/students/student-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { PreviewError } from "@/components/ui/preview-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranding } from "@/hooks/use-branding";
import { useSetPoints } from "@/hooks/use-groups";
import { useDeletePreview, useDeleteStudent, useResetPassword, useStudentOverview, useUpdateStudent } from "@/hooks/use-students";
import { api, ApiError, saveBlob } from "@/lib/api";
import { morphName } from "@/lib/motion";
import { groupPair } from "@/lib/object-palette";
import { stageLabel } from "@/lib/courses";
import { textDir } from "@/lib/objects";
import { fileNote, levelWord } from "@/lib/student-file";
import { NO_GROUP_PAIR } from "@/lib/student-folders";
import { subscriptionChip } from "@/lib/student-profile";
import type { StudentDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { credentialsMessage, greetingMessage, waLink } from "@/lib/whatsapp";

const heroChip = "inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-black/25 px-[15px] text-[15px] font-medium text-white";
const heroButton = "ds-press inline-flex min-h-12 items-center gap-2 rounded-[15px] px-5 font-semibold";
const quietButton = "ds-press inline-flex min-h-11 items-center gap-2 rounded-[14px] px-3.5 text-sm text-white/85 hover:bg-black/20";
const CAIRO_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" });

/** «ملف الطالب» (PHASE-R R6, design v2 Main `student`): the file tab and the hero in the group's
 *  colours, six numbers, the score against the group, every answer, every result, the level per lesson,
 *  eight weeks of practice, attendance, points and stickers; then the points history, notes and lessons. */
export default function StudentProfilePage() {
  const studentId = Number(useParams<{ id: string }>().id);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useStudentOverview(studentId);
  const { data: branding } = useBranding();
  const update = useUpdateStudent(studentId);
  const resetPassword = useResetPassword();
  const deleteStudent = useDeleteStudent();
  const setPoints = useSetPoints(data?.group?.id ?? 0);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const deletePreview = useDeletePreview(confirmDelete ? studentId : null);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-64 w-full rounded-[30px]" />
        <Skeleton className="h-24 w-full rounded-[24px]" />
        <Skeleton className="h-72 w-full rounded-[24px]" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل ملف الطالب، جرّبي تاني"} onRetry={() => refetch()} />;

  const student: StudentDetail = data.student;
  const file = data.file;
  const brand = branding?.display_name ?? "";
  const chip = subscriptionChip(student.effective_subscription, student.subscription_expires_at);
  const pair = data.group ? groupPair(data.group.color_key) : NO_GROUP_PAIR;
  const average = file?.average ?? null;
  const wa = waLink(student.guardian_phone, greetingMessage(student.full_name, brand)) ?? waLink(student.phone, greetingMessage(student.full_name, brand));

  async function handleUpdate(payload: Parameters<typeof update.mutateAsync>[0]) {
    try {
      await update.mutateAsync(payload);
      setEditOpen(false);
      toast.success("اتحفظت التعديلات");
    } catch {
      // shown inside the form (useUpdateStudent is silent)
    }
  }

  async function handleReset() {
    try {
      const result = await resetPassword.mutateAsync({ id: studentId });
      setPassword(result.generated_password);
    } catch {
      // global toast
    }
  }

  async function handleDelete() {
    try {
      await deleteStudent.mutateAsync(studentId);
      toast.success(`اتمسح ${student.full_name}`);
      router.push("/admin/students");
    } catch {
      // global toast
    }
  }

  async function downloadReport() {
    setDownloading(true);
    try {
      const { blob, filename } = await api.getBlob(`/admin/reports/students/${studentId}.pdf`);
      saveBlob(blob, filename || `student-${studentId}-report.pdf`);
      toast.success("نزل التقرير PDF، ابعتيه لولي الأمر");
    } catch {
      toast.error("مقدرناش ننزّل التقرير، جرّبي تاني");
    } finally {
      setDownloading(false);
    }
  }

  async function stepPoints(delta: number) {
    if (!data?.points) return;
    try {
      await setPoints.mutateAsync({ studentId, points: Math.max(0, data.points.points + delta) });
      await queryClient.invalidateQueries({ queryKey: ["admin", "students", studentId, "overview"] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "مقدرناش نغيّر النقط، جرّبي تاني");
    }
  }

  const link = typeof window === "undefined" ? "" : `${window.location.origin}/login`;
  const credentials = password ? credentialsMessage({ name: student.full_name, code: student.student_code ?? "", password, link, brand }) : "";

  return (
    <div className="flex flex-col gap-4">
      <Link href="/admin/students" className="inline-flex min-h-11 items-center self-start rounded-[14px] border border-border bg-surface px-[18px] text-[15px]">
        → الطلبة
      </Link>

      <FileHeader
        label="ملف الطالب"
        tag={student.student_code ?? undefined}
        pair={pair}
        title={student.full_name}
        morph={morphName("student", student.id)}
        aside={
          <div className="self-center px-2 text-center sm:px-6">
            <strong dir="ltr" className="block font-num text-[88px] font-bold leading-none tracking-[-4px] sm:text-[132px] sm:tracking-[-5px]">
              {average == null ? "–" : `${average}%`}
            </strong>
            <span className="font-display text-[26px]">{levelWord(average)}</span>
          </div>
        }
      >
        <div className="flex flex-wrap gap-2">
          {student.phone ? (
            <span className={heroChip}>
              <Phone size={17} aria-hidden /> <span dir="ltr" className="font-num">{student.phone}</span>
            </span>
          ) : null}
          {student.address ? (
            <span className={heroChip}>
              <MapPin size={17} aria-hidden /> {student.address}
            </span>
          ) : null}
          {data.group ? (
            <Link href={`/admin/groups/${data.group.id}`} className={cn(heroChip, "hover:bg-black/35")}>
              <bdi dir={textDir(data.group.name)}>{data.group.name}</bdi>
            </Link>
          ) : (
            <span className={heroChip}>من غير جروب</span>
          )}
          {/* Foundation rule 1.3.1: the stage is its own chip, from the group's stage field. */}
          {data.group?.track && data.group.stage ? (
            <span className={heroChip}><bdi dir="ltr">{stageLabel(data.group.track, data.group.stage)}</bdi></span>
          ) : null}
          <span className={cn(heroChip, "bg-white/90 font-semibold text-[#210A28]")}>الاشتراك {chip.text}</span>
          {!student.is_active ? <span className={cn(heroChip, "bg-danger-soft text-danger-fg")}>الحساب مقفول</span> : null}
          <PortalChip data={data} brand={brand} className={cn(heroChip, "no-underline hover:bg-black/35")} />
        </div>
        {file ? (
          <p className="mt-4 border-t-2 border-dashed border-white/50 pt-3.5 font-hand text-[19px] font-semibold leading-[1.75]">{fileNote(student.full_name, file)}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2.5">
          {wa ? (
            <a href={wa} target="_blank" rel="noreferrer" className={cn(heroButton, "bg-white text-[#210A28]")}>
              <MessageCircle size={17} aria-hidden /> واتساب
            </a>
          ) : null}
          <button type="button" onClick={downloadReport} disabled={downloading} className={cn(heroButton, "border-2 border-white/75 disabled:opacity-60")}>
            ابعتي التقرير
          </button>
          <button type="button" onClick={() => { update.reset(); setEditOpen(true); }} className={cn(heroButton, "border-2 border-white/75")}>
            عدّلي بياناته
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" onClick={handleReset} disabled={resetPassword.isPending} className={cn(quietButton, "disabled:opacity-60")}>
            <KeyRound size={15} aria-hidden /> باسورد جديد
          </button>
          <button type="button" onClick={() => setConfirmDelete(true)} className={quietButton}>
            <Trash2 size={15} aria-hidden /> امسحي الطالب
          </button>
        </div>
      </FileHeader>

      {file ? (
        <>
          <FileKpis data={data} file={file} />
          <div className="flex flex-wrap gap-4">
            <ScoreAgainstGroup file={file} />
            <AnswersSplit file={file} />
          </div>
          <ResultsTable exams={data.exams} />
          <div className="flex flex-wrap gap-4">
            <LessonLevels file={file} />
            <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-4">
              <Activity file={file} pair={pair} today={CAIRO_DAY.format(new Date())} />
              <AttendanceStrip data={data} />
            </div>
          </div>
          <PointsBlock data={data} file={file} onStep={stepPoints} busy={setPoints.isPending} />
        </>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <StudentPointsHistory studentId={student.id} className="lg:col-span-7 lg:self-start" />
        <NotesCard data={data} />
        <AccessCard data={data} className="lg:col-span-12" />
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        {editOpen ? <StudentFormDrawer mode="edit" initial={student} loading={update.isPending} error={update.error as ApiError | null} onSubmit={handleUpdate} /> : null}
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`مسح ${student.full_name}`}
        destructive
        loading={deleteStudent.isPending}
        onConfirm={handleDelete}
        description={
          deletePreview.data ? (
            <span>
              هيتمسح كل اللي يخصه نهائيًا: {deletePreview.data.groups} جروب، {deletePreview.data.attempts} محاولة امتحان،{" "}
              {deletePreview.data.attendance} حضور. الكود بتاعه مش هيتدّى لطالب تاني.
            </span>
          ) : deletePreview.error ? (
            <PreviewError onRetry={() => deletePreview.refetch()} />
          ) : (
            "بيحمّل…"
          )
        }
      />

      <Dialog open={!!password} onOpenChange={(open) => !open && setPassword(null)}>
        {password ? (
          <DialogContent className="sm:max-w-sm text-center">
            <DialogTitle>الباسورد الجديد</DialogTitle>
            <p className="mt-1 text-sm text-text-muted">بيظهر مرة واحدة بس، ابعتيه دلوقتي.</p>
            <p className="ltr mt-4 rounded-md bg-surface-2 py-3 font-num text-h1 tracking-wider">{password}</p>
            <div className="mt-4 flex flex-col gap-2">
              {[
                { label: "للطالب", href: waLink(student.phone, credentials), look: "bg-success-soft text-success-fg" },
                { label: "لولي الأمر", href: waLink(student.guardian_phone, credentials), look: "bg-[#128C4B] text-white" },
              ].map((b) =>
                b.href ? (
                  <a key={b.label} href={b.href} target="_blank" rel="noreferrer" className={cn("ds-press flex h-11 items-center justify-center gap-2 rounded-[14px] text-sm font-semibold", b.look)}>
                    <MessageCircle size={17} aria-hidden /> {b.label}
                  </a>
                ) : null,
              )}
              <button type="button" onClick={() => setPassword(null)} className="h-11 rounded-[14px] border border-border text-sm">
                تم
              </button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
