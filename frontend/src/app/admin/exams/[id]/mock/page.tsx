"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { BuilderHeader } from "@/components/builder/builder-header";
import { StepSchedule } from "@/components/builder/step-schedule";
import { MockQuestions } from "@/components/mock/mock-questions";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useExam } from "@/hooks/use-exams";
import { ApiError } from "@/lib/api";
import { MOCK_STEPS, mockBlueprint, readiness } from "@/lib/mock";

export default function MockExamPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-[22px]" />}>
      <MockSetup />
    </Suspense>
  );
}

/** SPEC §6.2 steps 2–3 of a saved mock: questions (images, key, lessons, bank), then schedule & publish. */
function MockSetup() {
  const id = Number(useParams<{ id: string }>().id);
  const router = useRouter();
  const asked = Number(useSearchParams().get("step")) === 3 ? 3 : 2;
  const { data: exam, isLoading, error, refetch } = useExam(id);
  const go = (s: 2 | 3) => router.push(`/admin/exams/${id}/mock${s === 3 ? "?step=3" : ""}`);

  if (isLoading) return <Skeleton className="h-96 rounded-[22px]" />;
  if (error || !exam) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الموك، جرّبي تاني"} onRetry={() => refetch()} />;

  const blueprint = mockBlueprint(exam);
  if (!blueprint) {
    return (
      <p className="rounded-[22px] border border-border bg-surface p-6 text-sm">
        الامتحان ده مش موك.{" "}
        <Link href={`/admin/exams/${id}`} className="text-accent underline">افتح صفحة الامتحان</Link>
      </p>
    );
  }
  const state = readiness(exam.questions, blueprint.questions);
  // Step 3 needs every image and the key; a link straight to it falls back to step 2.
  const step = asked === 3 && state.full && state.keyDone ? 3 : 2;

  return (
    <div>
      <BuilderHeader step={step} title={exam.title} steps={MOCK_STEPS} crumb="موك" />
      <div className="mt-1.5 text-[13px] text-text-muted">
        <bdi dir="ltr">{blueprint.source_label}</bdi> · {exam.group_name ?? exam.course_title}
        {exam.is_published ? <span className="ms-2 rounded-full bg-success-soft px-2 py-0.5 text-xs text-success-fg">منشور</span> : null}
      </div>
      {step === 2 ? (
        <MockQuestions exam={exam} size={blueprint.questions} onNext={() => go(3)} />
      ) : (
        <StepSchedule exam={exam} onBack={() => go(2)} backLabel="رجوع للأسئلة" />
      )}
    </div>
  );
}
