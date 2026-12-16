"use client";

import { MessageCircle } from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { GroupBoard } from "@/components/student-home/group-board";
import { ContinueCard, CoursesCard, NextExamCard, ResultsCard } from "@/components/student-home/home-cards";
import { PointsCard } from "@/components/student-home/points-card";
import { StageHero } from "@/components/student-home/stage-hero";
import { useBranding } from "@/hooks/use-branding";
import { useDashboard } from "@/hooks/use-dashboard";
import { useMe } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { safeHref } from "@/lib/safe-url";
import type { AccessBlockedReason } from "@/lib/types";

const ACCESS_BLOCKED_MESSAGE: Record<AccessBlockedReason, string> = {
  subscription_expired: "انتهى اشتراكك — تواصل معنا لتجديده والوصول لكل الكورسات.",
  subscription_pending: "اشتراكك قيد المراجعة حاليًا — هيتفعّل قريبًا.",
  subscription_suspended: "تم إيقاف اشتراكك مؤقتًا — تواصل مع الإدارة.",
};

/** Student home (design/Student-Home.dc.html): current stage, group points and stickers, group board,
 *  next quiz / mock, latest results, where to continue. Goal + countdown (P7), average and
 *  "محتاج مراجعة" (P3/P4) join this grid in their phases. */
export default function DashboardPage() {
  const { data: me } = useMe();
  const { data: branding } = useBranding();
  const { data, isLoading, error, refetch } = useDashboard();
  const firstName = me?.full_name.split(" ")[0] ?? "";

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل الرئيسية"} onRetry={() => refetch()} />;

  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Skeleton className="h-56 w-full rounded-[34px] lg:col-span-12" />
        <Skeleton className="h-64 w-full rounded-[30px] lg:col-span-7" />
        <Skeleton className="h-64 w-full rounded-[30px] lg:col-span-5" />
      </div>
    );
  }

  if (data.access_blocked) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="text-h1">أهلاً {firstName}</h1>
        <div className="flex flex-col items-center gap-3 rounded-[30px] border border-warning-soft bg-warning-soft px-6 py-10 text-center">
          <p className="text-body-lg text-warning-fg">{ACCESS_BLOCKED_MESSAGE[data.access_blocked.reason]}</p>
          {branding?.whatsapp_url ? (
            <a
              href={safeHref(branding.whatsapp_url)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-body-sm font-medium text-primary-fg hover:bg-primary-hover"
            >
              <MessageCircle size={16} /> تواصل عبر واتساب
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  const points = data.points;
  const stage = points?.stage ?? null;
  // The current course is the group's course; without a group, the first course still gives a
  // "continue" card.
  const current = data.courses.find((c) => c.id === points?.course_id) ?? (points ? undefined : data.courses[0]);

  return (
    <div className="grid grid-flow-row-dense grid-cols-1 gap-5 lg:grid-cols-12">
      <StageHero firstName={firstName} points={points} course={current} />
      {points ? (
        <>
          <PointsCard card={points} />
          <GroupBoard card={points} />
        </>
      ) : null}
      {data.next_exam ? <NextExamCard exam={data.next_exam} stage={stage} /> : null}
      {data.recent_results.length ? <ResultsCard results={data.recent_results} stage={stage} /> : null}
      <ContinueCard course={current} session={data.next_session} attendance={data.attendance} />
      <CoursesCard courses={data.courses} />
    </div>
  );
}
