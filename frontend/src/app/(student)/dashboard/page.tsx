"use client";

import { MessageCircle } from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { GroupBoard } from "@/components/student-home/group-board";
import { ContinueCard, NextExamCard, ResultsCard } from "@/components/student-home/home-cards";
import { PointsCard } from "@/components/student-home/points-card";
import { StageHero } from "@/components/student-home/stage-hero";
import { useBranding } from "@/hooks/use-branding";
import { useDashboard } from "@/hooks/use-dashboard";
import { useMe } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { ACCESS_BLOCKED, blockedAsk } from "@/lib/student-home";

/** Student home (design/Student-Home.dc.html): current stage, group points and stickers, group board,
 *  next quiz / mock, latest results, where to continue. Goal + countdown (P7), average and
 *  "محتاج مراجعة" (P3/P4) join this grid in their phases. */
export default function DashboardPage() {
  const { data: me } = useMe();
  const { data: branding } = useBranding();
  const { data, isLoading, error, refetch } = useDashboard();
  const firstName = me?.full_name.split(" ")[0] ?? "";

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الرئيسية، جرّب تاني"} onRetry={() => refetch()} />;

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
    const reason = data.access_blocked.reason;
    const ask = blockedAsk(reason, me?.full_name ?? "", me?.student_code, branding?.whatsapp_url);
    return (
      <div className="flex flex-col gap-5">
        <h1 className="font-display text-[40px] font-normal leading-tight">أهلاً {firstName}</h1>
        <div className="flex flex-col items-center gap-4 rounded-[30px] border border-warning-soft bg-warning-soft px-6 py-10 text-center">
          <p className="text-lg font-semibold text-warning-fg">{ACCESS_BLOCKED[reason].text}</p>
          {ask ? (
            <a
              href={ask}
              target="_blank"
              rel="noopener noreferrer"
              className="ds-press flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-fg"
            >
              <MessageCircle size={17} aria-hidden /> كلّم د. سعاد على واتساب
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
      <ContinueCard
        lesson={data.next_lesson}
        seen={data.lessons_seen ?? 0}
        total={data.lessons_total ?? 0}
        session={data.next_session}
        attendance={data.attendance}
      />
    </div>
  );
}
