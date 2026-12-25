"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { BuilderHeader } from "@/components/builder/builder-header";
import { StepLessons, type StepLessonsValues, type TargetOption } from "@/components/builder/step-lessons";
import { StepPreview } from "@/components/builder/step-preview";
import { StepSchedule } from "@/components/builder/step-schedule";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useExam, useRedrawExam, useUpdateExam } from "@/hooks/use-exams";
import { useStages } from "@/hooks/use-groups";
import { ApiError } from "@/lib/api";
import { sameBlueprint } from "@/lib/builder";

export default function BuildExamPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-[22px]" />}>
      <Builder />
    </Suspense>
  );
}

/** Steps 1–3 of a saved Basics draft: change percentages (redraw), preview with swap, schedule & publish. */
function Builder() {
  const id = Number(useParams<{ id: string }>().id);
  const raw = Number(useSearchParams().get("step"));
  const step = (raw === 1 || raw === 3 ? raw : 2) as 1 | 2 | 3;
  const router = useRouter();
  const { data: exam, isLoading, error, refetch } = useExam(id);
  const { data: stages, error: stagesError, refetch: refetchStages } = useStages();
  const redraw = useRedrawExam(id);
  const update = useUpdateExam(id);
  const go = (s: 1 | 2 | 3) => router.push(`/admin/exams/${id}/build?step=${s}`);

  if (isLoading) return <Skeleton className="h-96 rounded-[22px]" />;
  if (error || !exam) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الامتحان، جرّبي تاني"} onRetry={() => refetch()} />;

  const back = (
    <Link href={`/admin/exams/${id}`} className="text-accent underline">
      افتح صفحة الامتحان
    </Link>
  );
  if (exam.kind !== "basic" || !exam.blueprint) {
    return <p className="rounded-[22px] border border-border bg-surface p-6 text-sm">الامتحان ده مش معمول من البنك. {back}</p>;
  }
  if (exam.has_attempts && step < 3) {
    return (
      <div>
        <BuilderHeader step={step} title={exam.title} />
        <p className="mt-6 rounded-[22px] border border-border bg-surface p-6 text-sm">الطلبة بدأوا الامتحان، فالأسئلة اتقفلت. {back}</p>
      </div>
    );
  }

  const stage = stages?.find((s) => s.course_id === exam.course_id);
  const target: TargetOption = {
    value: exam.group_id ? `g:${exam.group_id}` : `c:${exam.course_id}`,
    label: exam.group_name ?? `كل طلبة ${stage?.label ?? exam.course_title}`,
    courseId: exam.course_id,
    groupId: exam.group_id,
    track: stage?.track ?? "est",
  };

  async function submit(v: StepLessonsValues) {
    try {
      if (v.title !== exam!.title || v.durationMinutes !== exam!.duration_minutes) {
        await update.mutateAsync({ title: v.title, duration_minutes: v.durationMinutes });
      }
      // Same percentages → keep the drawn questions (and any swaps); otherwise draw again.
      if (!sameBlueprint(v.blueprint, exam!.blueprint!)) await redraw.mutateAsync(v.blueprint);
      go(2);
    } catch {
      // shown in the summary
    }
  }

  return (
    <div>
      <BuilderHeader step={step} title={exam.title} />
      {step === 1 ? (
        stages ? (
          <StepLessons
            key={exam.id}
            targets={[target]}
            lockedTarget
            initial={{ title: exam.title, durationMinutes: exam.duration_minutes, target, blueprint: exam.blueprint }}
            pending={redraw.isPending || update.isPending}
            error={redraw.error ? (redraw.error instanceof ApiError ? redraw.error.message : "مقدرناش نسحب الأسئلة، جرّبي تاني") : null}
            onSubmit={submit}
          />
        ) : stagesError ? (
          <div className="mt-6">
            <ErrorState message={stagesError instanceof ApiError ? stagesError.message : "مقدرناش نحمّل المراحل، جرّبي تاني"} onRetry={() => refetchStages()} />
          </div>
        ) : (
          <Skeleton className="mt-6 h-96 rounded-[22px]" />
        )
      ) : step === 2 ? (
        <StepPreview exam={exam} onBack={() => go(1)} onNext={() => go(3)} />
      ) : (
        <StepSchedule exam={exam} onBack={() => go(2)} />
      )}
    </div>
  );
}
