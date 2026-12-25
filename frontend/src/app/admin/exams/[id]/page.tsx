"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Lock, Trash2 } from "lucide-react";
import { FormEvent, Suspense, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/error-state";
import { PreviewError } from "@/components/ui/preview-error";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StageSelect } from "@/components/courses/stage-select";
import { parseStageKey } from "@/lib/courses";
import { useGroups } from "@/hooks/use-groups";
import { useDeleteExam, useExam, useExamDeletePreview, usePublishExam, useUnpublishExam, useUpdateExam } from "@/hooks/use-exams";
import { toCairoInputValue, fromCairoInputValue } from "@/lib/cairo-time";
import { EXAM_STATE_WORD } from "@/lib/admin-exams";
import { ApiError } from "@/lib/api";
import { examKindColor, textDir } from "@/lib/objects";
import { questionsLabel } from "@/lib/student-exams";
import { cn } from "@/lib/utils";
import type { AdminExamDetail } from "@/lib/types";
import { QuestionsTab } from "./questions-tab";
import { AnswerKeyTab } from "./answer-key-tab";
import { AttemptsTab } from "./attempts-tab";

const TABS = ["settings", "questions", "answer-key", "attempts"] as const;

// `?tab=attempts` opens a tab straight away (the admin home's «شوفي مين سلّم», PHASE-R R6); reading the
// URL needs a Suspense boundary.
export default function ExamBuilderPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ExamBuilderScreen />
    </Suspense>
  );
}

function ExamBuilderScreen() {
  const params = useParams<{ id: string }>();
  const wanted = useSearchParams().get("tab");
  const startTab = TABS.find((t) => t === wanted) ?? "settings";
  const examId = Number(params.id);
  const router = useRouter();

  const { data: exam, isLoading, error, refetch } = useExam(examId);
  const deleteExam = useDeleteExam();
  const deletePreview = useExamDeletePreview(examId);
  const publishExam = usePublishExam(examId);
  const unpublishExam = useUnpublishExam(examId);

  const [confirmDelete, setConfirmDelete] = useState(false);

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (error || !exam) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الامتحان، جرّبي تاني"} onRetry={() => refetch()} />;

  const readyToPublish = exam.question_count > 0 && exam.questions.every((q) => q.choices.filter((c) => c.is_correct).length === 1);
  const notReadyQuestions = exam.questions.filter((q) => q.choices.filter((c) => c.is_correct).length !== 1).map((q) => q.position);

  async function togglePublish() {
    try {
      if (exam!.is_published) {
        await unpublishExam.mutateAsync();
        toast.success("وقّفنا نشر الامتحان");
      } else {
        await publishExam.mutateAsync();
        toast.success("الامتحان اتنشر");
      }
    } catch {
      // toast already shown globally (also surfaces EXAM_NOT_READY with question numbers)
    }
  }

  async function handleDelete() {
    try {
      await deleteExam.mutateAsync(examId);
      toast.success(`اتمسح ${exam!.title}`);
      router.push("/admin/exams");
    } catch {
      // toast already shown globally
    }
  }

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <Link href="/admin/exams" className="inline-flex min-h-11 items-center self-start rounded-[14px] border border-border bg-surface px-[18px] text-[15px]">
        → الامتحانات
      </Link>

      <section
        aria-label={exam.title}
        className="relative rounded-[24px] border-t-[12px] bg-obj-paper px-5 pb-5 pt-5 text-obj-paper-ink shadow-[var(--fsh)] sm:px-7"
        style={{ borderTopColor: examKindColor(exam.kind === "mock" ? "mock" : "quiz") }}
      >
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span dir="ltr" className="rounded-[9px] px-3 py-[3px] font-bold text-white" style={{ background: examKindColor(exam.kind === "mock" ? "mock" : "quiz") }}>
            {exam.kind === "mock" ? "Mock" : "Quiz"}
          </span>
          <span className="text-obj-paper-muted">{EXAM_STATE_WORD[exam.state]}</span>
          <span className="text-obj-paper-muted">·</span>
          <bdi dir={textDir(exam.course_title)} className="text-obj-paper-muted">{exam.course_title}</bdi>
          {exam.group_name ? <bdi dir={textDir(exam.group_name)} className="text-obj-paper-muted">· {exam.group_name}</bdi> : null}
        </div>
        <h1 dir={textDir(exam.title)} className="m-0 mt-2 text-right font-display text-[clamp(32px,5vw,44px)] font-normal leading-tight">{exam.title}</h1>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-dashed border-obj-paper-line pt-3 text-sm">
          <li className="flex items-center gap-1.5">
            {exam.question_count > 0 ? <CheckCircle2 size={16} aria-hidden className="text-[#1E7A4C]" /> : <AlertTriangle size={16} aria-hidden className="text-[#9A5B00]" />}
            {exam.question_count > 0 ? questionsLabel(exam.question_count) : "لسه مفيش أسئلة"}
          </li>
          <li className="flex items-center gap-1.5">
            {readyToPublish ? <CheckCircle2 size={16} aria-hidden className="text-[#1E7A4C]" /> : <AlertTriangle size={16} aria-hidden className="text-[#9A5B00]" />}
            {readyToPublish ? "المفتاح جاهز" : `${notReadyQuestions.length} سؤال من غير إجابة صح`}
          </li>
          <li className="flex items-center gap-1.5">
            {exam.is_published ? <CheckCircle2 size={16} aria-hidden className="text-[#1E7A4C]" /> : <AlertTriangle size={16} aria-hidden className="text-obj-paper-muted" />}
            {exam.is_published ? "منشور للطلبة" : "مش منشور"}
          </li>
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={togglePublish}
            disabled={publishExam.isPending || unpublishExam.isPending || (!exam.is_published && !readyToPublish)}
            className={cn(
              "ds-press inline-flex min-h-12 items-center rounded-[15px] px-5 font-semibold disabled:opacity-50",
              exam.is_published ? "border-2 border-obj-paper-ink" : "bg-accent text-on-accent",
            )}
          >
            {exam.is_published ? "وقّفي النشر" : "انشري الامتحان"}
          </button>
          {exam.kind === "basic" && exam.blueprint && !exam.has_attempts ? (
            <Link href={`/admin/exams/${exam.id}/build?step=2`} className="ds-press inline-flex min-h-12 items-center rounded-[15px] border-2 border-obj-paper-ink px-5 font-semibold">
              بدّلي الأسئلة من البنك
            </Link>
          ) : null}
          {exam.kind === "mock" ? (
            <Link href={`/admin/exams/${exam.id}/mock`} className="ds-press inline-flex min-h-12 items-center rounded-[15px] border-2 border-obj-paper-ink px-5 font-semibold">
              صور الموك ومفتاحه ودروسه
            </Link>
          ) : null}
          <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-[12px] px-3 text-sm font-medium text-[#B3261E] hover:bg-black/5">
            <Trash2 size={15} aria-hidden /> امسحي الامتحان
          </button>
        </div>
      </section>

      {exam.has_attempts ? (
        <p className="m-0 flex items-start gap-2 rounded-[16px] bg-info-soft px-4 py-3 text-sm text-info-fg">
          <Lock size={16} aria-hidden className="mt-0.5 flex-none" />
          في طلبة بدأوا الامتحان، فالأسئلة والدرجات والإجابات الصح اتقفلت ومينفعش تتغيّر. تقدري تغيّري الموضوع والصعوبة والشرح بس.
        </p>
      ) : null}

      <Tabs defaultValue={startTab} dir="rtl">
        <TabsList className="grid h-auto w-full max-w-[680px] grid-cols-2 gap-1 rounded-[20px] border border-border bg-surface p-1.5 shadow-[var(--sh)] sm:grid-cols-4">
          {(
            [
              ["settings", "الإعدادات"],
              ["questions", `الأسئلة (${exam.question_count})`],
              ["answer-key", "مفتاح الإجابة"],
              ["attempts", "المحاولات"],
            ] as const
          ).map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="min-h-11 rounded-[14px] text-[15px] font-semibold [--pill:var(--accent)] data-[state=active]:text-on-accent">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="settings" className="mt-5">
          <SettingsTab exam={exam} />
        </TabsContent>
        <TabsContent value="questions" className="mt-5">
          <QuestionsTab exam={exam} />
        </TabsContent>
        <TabsContent value="answer-key" className="mt-5">
          <AnswerKeyTab exam={exam} />
        </TabsContent>
        <TabsContent value="attempts" className="mt-5">
          <AttemptsTab exam={exam} />
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`تمسحي ${exam.title}؟`}
        destructive
        loading={deleteExam.isPending}
        onConfirm={handleDelete}
        description={
          deletePreview.data ? (
            <span>
              هيتمسح {deletePreview.data.questions} سؤال ومش هيرجعوا.
              {deletePreview.data.attempts > 0 ? (
                <strong className="mt-2 block text-danger-fg">
                  خلي بالك: {deletePreview.data.attempts} محاولة للطلبة في الامتحان ده هتتمسح كمان.
                </strong>
              ) : null}
            </span>
          ) : deletePreview.error ? <PreviewError onRetry={() => deletePreview.refetch()} /> : "بنحمّل…"
        }
      />
    </div>
  );
}

function SettingsTab({ exam }: { exam: AdminExamDetail }) {
  const updateExam = useUpdateExam(exam.id);
  const { data: groupsPage } = useGroups();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const groupValue = String(form.get("group_id") || "");
    const startsValue = String(form.get("starts_at") || "");
    const endsValue = String(form.get("ends_at") || "");
    try {
      await updateExam.mutateAsync({
        title: String(form.get("title") || "").trim(),
        description: String(form.get("description") || "").trim(),
        ...parseStageKey(String(form.get("stage_key") || "")),
        group_id: groupValue ? Number(groupValue) : null,
        duration_minutes: Number(form.get("duration_minutes") || 30),
        passing_score: Number(form.get("passing_score") || 50),
        max_attempts: Number(form.get("max_attempts") || 1),
        starts_at: startsValue ? fromCairoInputValue(startsValue) : null,
        ends_at: endsValue ? fromCairoInputValue(endsValue) : null,
      });
      toast.success("اتحفظت الإعدادات");
    } catch {
      // toast already shown globally
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-4 rounded-[24px] border border-border bg-surface p-5 shadow-[var(--sh)] sm:p-6">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="title">اسم الامتحان</Label>
        <Input id="title" name="title" required minLength={2} defaultValue={exam.title} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="description">وصف قصير</Label>
        <Textarea id="description" name="description" rows={3} defaultValue={exam.description} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="stage_key">المرحلة</Label>
          <StageSelect currentCourseId={exam.course_id} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group_id">جروب معيّن (لو عايزة)</Label>
          <select id="group_id" name="group_id" defaultValue={exam.group_id || ""} className="h-11 rounded-[12px] border border-border bg-surface px-3 text-sm">
            <option value="">كل طلبة المرحلة</option>
            {(groupsPage?.items || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="duration_minutes">المدة (دقيقة)</Label>
          <Input id="duration_minutes" name="duration_minutes" type="number" min={1} max={600} defaultValue={exam.duration_minutes} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="passing_score">النجاح من (%)</Label>
          <Input id="passing_score" name="passing_score" type="number" min={0} max={100} defaultValue={exam.passing_score} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="max_attempts">كام محاولة</Label>
          <Input id="max_attempts" name="max_attempts" type="number" min={1} max={10} defaultValue={exam.max_attempts} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="starts_at">يفتح (بتوقيت القاهرة)</Label>
          <Input id="starts_at" name="starts_at" type="datetime-local" defaultValue={toCairoInputValue(exam.starts_at)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ends_at">يقفل (بتوقيت القاهرة)</Label>
          <Input id="ends_at" name="ends_at" type="datetime-local" defaultValue={toCairoInputValue(exam.ends_at)} />
        </div>
      </div>
      {updateExam.error ? <p className="text-body-sm text-danger-fg">{(updateExam.error as ApiError).message}</p> : null}
      <Button className="self-start" loading={updateExam.isPending}>احفظي</Button>
    </form>
  );
}
