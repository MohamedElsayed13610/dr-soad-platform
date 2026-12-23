"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AttemptReportView } from "@/components/report/attempt-report";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminAttemptReport } from "@/hooks/use-admin-attempts";
import { useBranding } from "@/hooks/use-branding";
import { ApiError } from "@/lib/api";

/** SPEC §6.4 "admin version for any student": the student's report, without share. */
export default function AdminAttemptReportPage() {
  const params = useParams<{ attemptId: string }>();
  const { data, isLoading, error, refetch } = useAdminAttemptReport(Number(params.attemptId));
  const { data: brand } = useBranding();

  return (
    <div className="ds-admin-page">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link
          href={data ? `/admin/exams/${data.exam_id}` : "/admin/exams"}
          aria-label="رجوع"
          className="flex size-11 items-center justify-center rounded-[14px] border border-border bg-surface"
        >
          <ArrowRight size={18} aria-hidden />
        </Link>
        <span className="text-sm text-text-muted">
          الامتحانات / تقرير {data ? <bdi>{data.student_name}</bdi> : null}
        </span>
      </div>
      {isLoading ? (
        <Skeleton className="h-[60vh] w-full rounded-[36px]" />
      ) : error || !data ? (
        <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل التقرير، جرّبي تاني"} onRetry={() => refetch()} />
      ) : (
        <AttemptReportView report={data} brand={brand?.display_name ?? ""} audience="admin" />
      )}
    </div>
  );
}
