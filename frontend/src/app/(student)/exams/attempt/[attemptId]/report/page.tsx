"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AttemptReportView } from "@/components/report/attempt-report";
import { ErrorState } from "@/components/ui/error-state";
import { PaperSkeleton } from "@/components/objects/skeletons";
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
    <div className="mx-auto flex max-w-[1100px] flex-col gap-4">
      {/* Back to the handed-in tab, where this paper sits (design `back`). */}
      <Link href={practice ? "/mistakes" : "/exams?tab=done"} className="flex w-fit items-center gap-1.5 text-sm text-text-muted hover:text-text">
        <ArrowRight size={16} aria-hidden className="rtl-flip" /> {practice ? "أخطائي" : "الامتحانات"}
      </Link>
      {isLoading ? (
        <PaperSkeleton />
      ) : error || !data ? (
        <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل التقرير، جرّب تاني"} onRetry={() => refetch()} />
      ) : (
        <AttemptReportView report={data} brand={brand?.display_name ?? ""} audience="student" />
      )}
    </div>
  );
}
