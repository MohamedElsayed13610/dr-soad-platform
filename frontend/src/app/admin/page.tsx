"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { ExamPaper } from "@/components/objects/exam-paper";
import { GroupBox } from "@/components/objects/group-box";
import { BoxSkeleton, PaperSkeleton } from "@/components/objects/skeletons";
import { ErrorState } from "@/components/ui/error-state";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminDashboard } from "@/hooks/use-admin-dashboard";
import { examDeadline, greeting, groupBox, homeTitle, solvedText, todayState, type TodayState } from "@/lib/admin-home";
import { ApiError } from "@/lib/api";
import { cairoDate } from "@/lib/cairo-time";
import { stageLabel } from "@/lib/courses";
import { time } from "@/lib/live";
import { morphName } from "@/lib/motion";
import { groupPair } from "@/lib/object-palette";
import { scoreFill, textDir } from "@/lib/objects";
import type { AdminDashboardOut, AdminNeed, AdminWarningSeverity } from "@/lib/types";
import { cn } from "@/lib/utils";

// On phones the papers and boxes sit in one row that scrolls sideways (snapping), not a long column.
const PHONE_ROW = "max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:pb-2";
const PHONE_ITEM = "max-sm:w-[78%] max-sm:shrink-0 max-sm:snap-start";

/** The clock for today's rows: once a minute is enough. */
function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** PHASE-R R6 `admin` row: today's sessions, exams open now, the groups, «محتاجين منك دلوقتي», the
 *  latest results -- all from the one `/admin/dashboard` request. */
export default function AdminHomePage() {
  const { data, isLoading, error, refetch } = useAdminDashboard();
  if (isLoading) return <HomeSkeleton />;
  if (error || !data) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الصفحة، جرّبي تاني"} onRetry={() => refetch()} />;
  return <Home data={data} />;
}

function Home({ data }: { data: AdminDashboardOut }) {
  const now = useMinuteClock();
  return (
    <div>
      <header>
        <div className="text-sm font-semibold text-text-muted">{greeting(new Date(now))}</div>
        <h1 className="mt-1 font-display text-[34px] font-normal leading-tight sm:text-[44px]">{homeTitle(data.today.length, data.open_exams.length)}</h1>
      </header>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Needs needs={data.needs} />
        <Today data={data} now={now} />
      </div>

      <section aria-labelledby="open-exams" className="mt-9">
        <SectionHead id="open-exams" title="امتحانات مفتوحة دلوقتي" href="/admin/exams" link="كل الامتحانات" />
        {data.open_exams.length ? (
          <div className={cn("mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-x-5 gap-y-3", PHONE_ROW)}>
            {data.open_exams.map((e, i) => (
              <div key={e.id} className={cn("pt-4", PHONE_ITEM)}>
                <ExamPaper
                  kind={e.kind === "mock" ? "mock" : "quiz"}
                  title={e.title}
                  meta={`${stageLabel(e.track, e.stage)} · ${solvedText(e)}`}
                  state="مفتوح"
                  when={examDeadline(e, now)}
                  cta="شوفي مين سلّم"
                  action="go"
                  href={`/admin/exams/${e.id}?tab=attempts`}
                  index={i}
                />
              </div>
            ))}
          </div>
        ) : (
          <Empty text="مفيش امتحانات مفتوحة دلوقتي" href="/admin/exams/new" link="اعملي امتحان" />
        )}
      </section>

      <div className="mt-9 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section aria-labelledby="home-groups" className="min-w-0 lg:col-span-8">
          <SectionHead id="home-groups" title="الجروبات" href="/admin/groups" link="كل الجروبات" />
          {data.groups_preview.length ? (
            <div className={cn("grid grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))] gap-x-5", PHONE_ROW)}>
              {data.groups_preview.slice(0, 4).map((g, i) => (
                <div key={g.id} className={PHONE_ITEM}>
                  <GroupBox {...groupBox(g)} href={`/admin/groups/${g.id}`} morph={morphName("group", g.id)} index={i} />
                </div>
              ))}
            </div>
          ) : (
            <Empty text="لسه مفيش جروبات" href="/admin/groups" link="اعملي أول جروب" />
          )}
        </section>
        <LatestResults data={data} />
      </div>
    </div>
  );
}

function SectionHead({ id, title, href, link }: { id: string; title: string; href: string; link: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id={id} className="font-display text-[28px] font-normal leading-tight">{title}</h2>
      <MoreLink href={href}>{link}</MoreLink>
    </div>
  );
}

function MoreLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary-soft-fg underline-offset-4 hover:underline">
      {children}
      <ArrowLeft size={16} aria-hidden />
    </Link>
  );
}

function Empty({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <div className="mt-2 grid min-h-[140px] place-items-center gap-1 rounded-[26px] border-2 border-dashed border-border p-6 text-center">
      <p className="font-hand text-lg font-semibold text-text-muted">{text}</p>
      <MoreLink href={href}>{link}</MoreLink>
    </div>
  );
}

// -------------------------------------------------------------------------- محتاجين منك دلوقتي ----

const NEED_EDGE: Record<AdminWarningSeverity, string> = {
  danger: "border-s-danger-fg",
  warning: "border-s-warning-fg",
  info: "border-s-border-strong",
};

function Needs({ needs }: { needs: AdminNeed[] }) {
  return (
    <Panel title="محتاجين منك دلوقتي" className="lg:col-span-5">
      {needs.length ? (
        <ul className="flex flex-col gap-2.5">
          {needs.map((n) => (
            <li key={`${n.code}-${n.href}`}>
              <Link
                href={n.href}
                className={cn("ds-press flex min-h-[60px] items-center gap-3 rounded-[15px] border-s-4 bg-surface-2 px-3.5 py-2 hover:bg-primary-soft", NEED_EDGE[n.tone])}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="text-[15px] font-semibold">{n.title}</strong>
                  {n.detail ? <span className="text-[13px] text-text-muted">{n.detail}</span> : null}
                </span>
                {n.count !== null ? <span className="rounded-full bg-surface px-2.5 py-0.5 font-num text-sm font-bold">{n.count}</span> : null}
                <ArrowLeft size={16} aria-hidden className="shrink-0 text-text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="font-hand text-lg font-semibold text-text-muted">كله ماشي تمام</p>
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------------------------ النهارده ----

const TODAY_CHIP: Record<TodayState["tone"], string> = {
  live: "bg-accent text-on-accent",
  close: "bg-warning-soft text-warning-fg",
  later: "bg-surface text-text",
  done: "bg-surface text-text-muted",
};

function Today({ data, now }: { data: AdminDashboardOut; now: number }) {
  return (
    <Panel title="النهارده" aside={<MoreLink href="/admin/live">كل الحصص</MoreLink>} className="lg:col-span-7 lg:self-start">
      {data.today.length ? (
        <ul className="flex flex-col gap-2.5">
          {data.today.map((s) => {
            const state = todayState(s, now);
            const pair = groupPair(s.group_color);
            return (
              <li key={s.id}>
                <Link href={state.href} className="ds-press flex min-h-[64px] items-center gap-3 rounded-[15px] bg-surface-2 px-3.5 py-2 hover:bg-primary-soft">
                  <span aria-hidden className="h-10 w-2 shrink-0 rounded-full" style={{ background: s.group_name ? pair.front : "var(--border-strong)" }} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <strong dir="auto" className="truncate text-start text-[15px] font-semibold">{s.title}</strong>
                    <span className="text-[13px] text-text-muted">
                      <bdi dir={textDir(s.group_name ?? s.course_title)}>{s.group_name ?? s.course_title}</bdi> · <span className="font-num">{time(s.starts_at)} – {time(s.ends_at)}</span>
                    </span>
                  </span>
                  <span className={cn("shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold", TODAY_CHIP[state.tone])}>{state.word}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-1">
          <p className="font-hand text-lg font-semibold text-text-muted">مفيش حصص النهارده</p>
          <MoreLink href="/admin/live">جدولي حصة</MoreLink>
        </div>
      )}
    </Panel>
  );
}

// -------------------------------------------------------------------------------- آخر النتايج ----

function LatestResults({ data }: { data: AdminDashboardOut }) {
  return (
    <Panel title="آخر النتايج" className="lg:col-span-4 lg:mt-[52px] lg:self-start">
      {data.latest_results.length ? (
        <ul className="flex flex-col gap-2">
          {data.latest_results.map((r) => (
            <li key={r.attempt_id}>
              <Link href={`/admin/attempts/${r.attempt_id}/report`} className="ds-press flex min-h-[56px] items-center gap-3 rounded-[14px] px-2 py-1.5 hover:bg-surface-2">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: groupPair(r.group_color).front }} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate text-[15px] font-semibold">{r.student_name}</strong>
                  <span className="truncate text-[13px] text-text-muted"><bdi dir="ltr">{r.exam_title}</bdi> · {cairoDate(r.submitted_at)}</span>
                </span>
                <span className="shrink-0 rounded-full px-2.5 py-0.5 font-num text-sm font-bold text-[#210A28]" style={{ background: scoreFill(r.percentage) }}>
                  {r.percentage}%
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="font-hand text-lg font-semibold text-text-muted">لسه محدش سلّم امتحان</p>
      )}
    </Panel>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-5">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-12 w-80 max-w-full" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Skeleton className="h-64 rounded-[24px] lg:col-span-5" />
        <Skeleton className="h-64 rounded-[24px] lg:col-span-7" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-5">
        <PaperSkeleton />
        <PaperSkeleton className="max-sm:hidden" />
        <PaperSkeleton className="max-lg:hidden" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))] gap-5">
        <BoxSkeleton />
        <BoxSkeleton className="max-sm:hidden" />
      </div>
    </div>
  );
}
