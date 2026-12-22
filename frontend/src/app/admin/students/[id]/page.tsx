"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FileText, KeyRound, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AccessCard, AttendanceCard, ExamsCard, KpiTiles, NotesCard, ScoresCard } from "@/components/students/profile-cards";
import { StudentPointsHistory } from "@/components/points/points-history";
import { PortalChip } from "@/components/students/parent-portal";
import { StudentFormDrawer } from "@/components/students/student-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranding } from "@/hooks/use-branding";
import { useDeletePreview, useDeleteStudent, useResetPassword, useStudentOverview, useUpdateStudent } from "@/hooks/use-students";
import { api, ApiError, saveBlob } from "@/lib/api";
import { subscriptionChip } from "@/lib/student-profile";
import type { StudentDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { credentialsMessage, greetingMessage, waLink } from "@/lib/whatsapp";

const CHIP = { success: "bg-success-soft text-success-fg", warning: "bg-warning-soft text-warning-fg", danger: "bg-danger-soft text-danger-fg" } as const;
const GRADE_LABEL = { G10: "Grade 10", G11: "Grade 11", G12: "Grade 12" } as const;
const heroButton = "ds-press flex h-11 items-center gap-2 rounded-[14px] px-4 text-[13px]";

/** Admin student profile (design/Admin-Student.dc.html). Lesson levels (P3) and the parent
 *  portal + shared notes (P6) join in their phases. */
export default function StudentProfilePage() {
  const studentId = Number(useParams<{ id: string }>().id);
  const router = useRouter();
  const { data, isLoading, error, refetch } = useStudentOverview(studentId);
  const { data: branding } = useBranding();
  const update = useUpdateStudent(studentId);
  const resetPassword = useResetPassword();
  const deleteStudent = useDeleteStudent();
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const deletePreview = useDeletePreview(confirmDelete ? studentId : null);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-44 w-full rounded-[30px]" />
        <Skeleton className="h-28 w-full rounded-[22px]" />
        <Skeleton className="h-72 w-full rounded-[26px]" />
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل ملف الطالب"} onRetry={() => refetch()} />;

  const student: StudentDetail = data.student;
  const brand = branding?.display_name ?? "";
  const chip = subscriptionChip(student.effective_subscription, student.subscription_expires_at);
  const meta = [
    data.group?.course_title,
    student.grade_level ? GRADE_LABEL[student.grade_level] : null,
    data.group?.name,
    data.group?.schedule_text,
    data.group ? "لايف أونلاين" : "مش في جروب",
  ].filter(Boolean);
  const guardianWa = waLink(student.guardian_phone, greetingMessage(student.full_name, brand));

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
    } catch {
      toast.error("تعذر تحميل التقرير");
    } finally {
      setDownloading(false);
    }
  }

  const link = typeof window === "undefined" ? "" : `${window.location.origin}/login`;
  const credentials = password ? credentialsMessage({ name: student.full_name, code: student.student_code ?? "", password, link, brand }) : "";

  return (
    <div className="flex flex-col gap-4">
      <div className="text-[13px] text-text-muted">
        <Link href="/admin/students" className="hover:text-text">الطلبة</Link> / ملف الطالب
      </div>

      <section className="ds-rise relative flex flex-wrap items-center gap-[22px] overflow-hidden rounded-[30px] bg-deep px-7 py-[26px] text-on-dark">
        <div aria-hidden className="pointer-events-none absolute -left-[120px] -top-[200px] size-[420px] rounded-full bg-accent opacity-[0.26] blur-[70px]" />
        <span className="relative flex size-[86px] flex-none items-center justify-center rounded-[28px] bg-[var(--brand-200)] text-4xl font-bold text-primary">
          {student.full_name.trim().charAt(0) || "؟"}
        </span>
        <div className="relative min-w-0 flex-[1_1_300px]">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[28px] font-bold">{student.full_name}</h1>
            <span className="rounded-full bg-on-dark-tint px-2.5 py-1 font-num text-[13px]" dir="ltr">
              {student.student_code}
            </span>
            <span className={cn("rounded-full px-2.5 py-1 text-xs", CHIP[chip.tone])}>{chip.text}</span>
            {!student.is_active ? <span className="rounded-full bg-danger-soft px-2.5 py-1 text-xs text-danger-fg">الحساب مقفول</span> : null}
          </div>
          <div className="mt-1.5 text-sm text-on-dark-muted">
            {meta.map((part, i) => (
              <span key={i}>
                {i ? " · " : null}
                <bdi dir={/[\u0600-\u06FF]/.test(String(part)) ? "rtl" : "ltr"}>{part}</bdi>
              </span>
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-4 text-[13px] text-on-dark-accent">
            {student.phone ? <span dir="ltr">{student.phone}</span> : null}
            {student.guardian_name || student.guardian_phone ? (
              <span>
                ولي الأمر: {student.guardian_name || student.guardian_relation || "—"}
                {student.guardian_phone ? (
                  <>
                    {" · "}
                    <span dir="ltr">{student.guardian_phone}</span>
                  </>
                ) : null}
              </span>
            ) : null}
            {student.school ? <span>{student.school}</span> : null}
            <PortalChip data={data} brand={brand} />
          </div>
        </div>
        <div className="relative flex flex-wrap gap-2">
          {guardianWa ? (
            <a href={guardianWa} target="_blank" rel="noreferrer" className={cn(heroButton, "bg-[#128C4B] text-white")}>
              <MessageCircle size={17} aria-hidden /> واتساب ولي الأمر
            </a>
          ) : null}
          <button type="button" onClick={downloadReport} disabled={downloading} className={cn(heroButton, "bg-accent font-semibold text-on-accent disabled:opacity-60")}>
            <FileText size={16} aria-hidden /> تقرير PDF
          </button>
        </div>
        <div className="relative flex w-full flex-wrap gap-2 border-t border-on-dark-line pt-4">
          <button type="button" onClick={() => { update.reset(); setEditOpen(true); }} className={cn(heroButton, "h-9 bg-on-dark-tint text-on-dark")}>
            <Pencil size={15} aria-hidden /> تعديل البيانات
          </button>
          <button type="button" onClick={handleReset} disabled={resetPassword.isPending} className={cn(heroButton, "h-9 bg-on-dark-tint text-on-dark disabled:opacity-60")}>
            <KeyRound size={15} aria-hidden /> كلمة سر جديدة
          </button>
          <button type="button" onClick={() => setConfirmDelete(true)} className={cn(heroButton, "h-9 text-on-dark-muted hover:text-danger-fg")}>
            <Trash2 size={15} aria-hidden /> مسح الطالب
          </button>
        </div>
      </section>

      <KpiTiles data={data} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ScoresCard data={data} />
        <NotesCard data={data} />
        <AttendanceCard data={data} />
        <AccessCard data={data} />
        <StudentPointsHistory studentId={student.id} className="lg:col-span-12" />
      </div>

      <ExamsCard data={data} />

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
          ) : (
            "بيحمّل…"
          )
        }
      />

      <Dialog open={!!password} onOpenChange={(open) => !open && setPassword(null)}>
        {password ? (
          <DialogContent className="max-w-sm text-center">
            <DialogTitle>كلمة السر الجديدة</DialogTitle>
            <p className="mt-1 text-body-sm text-text-muted">بتظهر مرة واحدة بس، ابعتيها دلوقتي.</p>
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
