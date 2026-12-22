"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AttemptReportView } from "@/components/report/attempt-report";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useBranding } from "@/hooks/use-branding";
import { useAttemptReport } from "@/hooks/use-student-exams";
import { ApiError } from "@/lib/api";

export default function AttemptReportPage() {
  const params = useParams<{ attemptId: string }>();
  const attemptId = Number(params.attemptId);
  const { data, isLoading, error, refetch } = useAttemptReport(attemptId);
  const { data: brand } = useBranding();
  // A review quiz from «أخطائي» goes back there, not to the exams list.
  const practice = data?.exam_kind === "practice";

  return (
    <div className="mx-auto max-w-[1240px]">
      <div className="mb-4 flex items-center gap-3">
        <Link href={practice ? "/mistakes" : "/exams"} aria-label="رجوع" className="flex size-11 items-center justify-center rounded-[14px] border border-border bg-surface">
          <ArrowRight size={18} aria-hidden />
        </Link>
        <span className="text-sm text-text-muted">{practice ? "أخطائي / المراجعة" : "امتحاناتي / النتيجة"}</span>
      </div>
      {isLoading ? (
        <Skeleton className="h-[60vh] w-full rounded-[36px]" />
      ) : error || !data ? (
        <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل النتيجة"} onRetry={() => refetch()} />
      ) : (
        <AttemptReportView report={data} brand={brand?.display_name ?? ""} audience="student" />
      )}
    </div>
  );
}
