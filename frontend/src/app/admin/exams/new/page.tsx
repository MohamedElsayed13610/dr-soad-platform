"use client";

import { useRouter } from "next/navigation";
import { BuilderHeader } from "@/components/builder/builder-header";
import { StepLessons, type StepLessonsValues } from "@/components/builder/step-lessons";
import { useBuilderTargets } from "@/components/builder/use-builder-targets";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useBuildBasicExam } from "@/hooks/use-exams";
import { ApiError } from "@/lib/api";

/** New Basics exam (design Admin-Builder, SPEC §6.1): step 1 saves a draft with its drawn questions. */
export default function NewBasicExamPage() {
  const router = useRouter();
  const build = useBuildBasicExam();
  const { targets, isLoading, error, refetch } = useBuilderTargets();

  async function submit(v: StepLessonsValues) {
    try {
      const exam = await build.mutateAsync({
        title: v.title, course_id: v.target.courseId, group_id: v.target.groupId, duration_minutes: v.durationMinutes, blueprint: v.blueprint,
      });
      router.push(`/admin/exams/${exam.id}/build?step=2`);
    } catch {
      // shown in the summary
    }
  }

  return (
    <div>
      <BuilderHeader step={1} />
      {error ? (
        <div className="mt-6">
          <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الجروبات، جرّبي تاني"} onRetry={refetch} />
        </div>
      ) : isLoading ? (
        <Skeleton className="mt-6 h-96 rounded-[22px]" />
      ) : (
        <StepLessons
          targets={targets}
          pending={build.isPending}
          error={build.error ? (build.error instanceof ApiError ? build.error.message : "مقدرناش نسحب الأسئلة، جرّبي تاني") : null}
          onSubmit={submit}
        />
      )}
    </div>
  );
}
