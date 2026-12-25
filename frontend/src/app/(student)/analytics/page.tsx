"use client";

import { ChartNoAxesColumn } from "lucide-react";
import { useState } from "react";
import { TrendChart } from "@/components/analytics/trend-chart";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalytics } from "@/hooks/use-analytics";
import { CHART_TITLE, MAP_TITLE, PAGE_TITLE, STAGE_TAB, kpis, sideNote, topAndLow, trendNote, weekBars } from "@/lib/analytics";
import { ApiError } from "@/lib/api";
import { MASTERED_MIN_PERCENT, NEEDS_WORK_MIN_PERCENT, STATUS_COLORS, lessonLevel } from "@/lib/thresholds";
import type { AnalyticsLesson, AnalyticsOut, AnalyticsStage } from "@/lib/types";
import { cn } from "@/lib/utils";

const STAGES: AnalyticsStage[] = ["basics", "advanced"];
// The design's five KPI cards, in order: plum, rose, white, blush, white.
const KPI_TONES = [
  "bg-primary text-primary-fg",
  "bg-accent text-on-accent",
  "border border-border bg-surface text-text",
  "bg-primary-soft text-primary-soft-fg",
  "border border-border bg-surface text-text",
];
const card = "rounded-[28px] border border-border bg-surface p-5 sm:p-6";

// SPEC §13 / design Analytics.
export default function AnalyticsPage() {
  const [stage, setStage] = useState<AnalyticsStage | null>(null);
  const { data, isLoading, error, refetch, isPlaceholderData } = useAnalytics(stage);

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل تحليلاتك، جرّب تاني"} onRetry={() => refetch()} />;
  if (isLoading || !data) {
    return (
      <div>
        <Skeleton className="h-20 w-full max-w-xl" />
        <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5">
          {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[124px] rounded-3xl" />)}
        </div>
        <Skeleton className="mt-4 h-80 rounded-[28px]" />
      </div>
    );
  }

  return (
    <div className={cn("transition-opacity", isPlaceholderData && "opacity-60")} aria-busy={isPlaceholderData}>
      <header className="flex flex-wrap items-end gap-4">
        <div className="min-w-[min(100%,420px)] flex-1">
          <div className="text-sm font-semibold text-text-muted">تحليلاتي</div>
          <h1 className="mt-1 font-display text-[34px] font-normal leading-tight sm:text-[44px]">{PAGE_TITLE[data.stage]}</h1>
          <p className="mt-1 text-[13px] text-text-muted">كل مرحلة ليها تحليلاتها لوحدها · بتظهر المرحلة اللي إنت فيها، واللي خلصتها بتفضل موجودة للرجوع ليها</p>
        </div>
        <div role="group" aria-label="المرحلة" className="flex rounded-full bg-primary-soft p-1">
          {STAGES.map((s) => {
            const missing = data.stages.length > 0 && !data.stages.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={data.stage === s}
                disabled={missing}
                title={missing ? (s === "advanced" ? "لسه ما وصلتش للأدفانسد" : "مفيش مرحلة بيزكس") : undefined}
                onClick={() => setStage(s)}
                className={cn(
                  "min-h-11 rounded-full px-4 text-sm transition-colors sm:px-5",
                  data.stage === s ? "bg-primary text-primary-fg" : "text-primary-soft-fg",
                  missing && "cursor-not-allowed opacity-50",
                )}
              >
                {STAGE_TAB[s]}
              </button>
            );
          })}
        </div>
      </header>

      {data.stages.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon={ChartNoAxesColumn} title="تحليلاتك هتظهر هنا" description="أول ما تبدأ الدروس وتحل كويز، هتلاقي مستواك في كل درس هنا." />
        </div>
      ) : (
        <Body data={data} />
      )}
    </div>
  );
}

function Body({ data }: { data: AnalyticsOut }) {
  const note = trendNote(data);
  const { top, low } = topAndLow(data.lessons);
  const advanced = data.stage === "advanced";

  return (
    <>
      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] sm:gap-3.5" aria-label="ملخص">
        {kpis(data).map((k, i) => (
          <div key={k.label} className={cn("ds-rise rounded-3xl p-4 sm:p-5", KPI_TONES[i], i === 0 && "col-span-2 sm:col-span-1")}>
            <div className="text-[13px] opacity-85">{k.label}</div>
            <div className="mt-1.5 font-num text-[30px] font-bold leading-[1.1] sm:text-[34px]" dir="ltr" style={{ textAlign: "right" }}>
              {k.value}
              {k.unit ? <span className="text-[15px] opacity-70">{k.unit}</span> : null}
            </div>
            <div className="mt-1.5 truncate text-xs opacity-85">{k.ltrNote ? <bdi dir="ltr">{k.note}</bdi> : k.note || " "}</div>
          </div>
        ))}
      </section>

      <section className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className={cn(card, "min-w-0 lg:col-span-8")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold">{CHART_TITLE[data.stage]}</h2>
            {note ? (
              <span
                className="rounded-full px-3 py-1 text-[13px]"
                style={note.up
                  ? { background: STATUS_COLORS.mastered.soft, color: STATUS_COLORS.mastered.text }
                  : { background: STATUS_COLORS.needs_improvement.soft, color: STATUS_COLORS.needs_improvement.text }}
              >
                {note.text}
              </span>
            ) : null}
          </div>
          <TrendChart
            stage={data.stage}
            points={data.trend}
            max={data.advanced?.scaled_max ?? 800}
          />
        </div>

        <SideCard data={data} />

        <div className={cn(card, "min-w-0 lg:col-span-8")}>
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h2 className="text-[17px] font-semibold">{MAP_TITLE[data.stage]}</h2>
            <div className="flex gap-3 text-xs text-text-muted">
              <Legend color={STATUS_COLORS.mastered.solid} label={`${MASTERED_MIN_PERCENT}%+`} ltr />
              <Legend color={STATUS_COLORS.needs_work.solid} label={`${NEEDS_WORK_MIN_PERCENT}–${MASTERED_MIN_PERCENT - 1}%`} ltr />
              <Legend color={STATUS_COLORS.needs_improvement.solid} label={`أقل من ${NEEDS_WORK_MIN_PERCENT}%`} />
            </div>
          </div>
          {data.lessons.length ? (
            <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2.5">
              {data.lessons.map((l) => <LessonTile key={l.lesson_id} lesson={l} />)}
            </ul>
          ) : (
            <p className="mt-4 rounded-[18px] bg-primary-soft px-4 py-6 text-center text-sm text-text-muted">
              {advanced ? "لما تحل موك أسئلتها متقسمة على الدروس، هتلاقي مستواك في كل درس هنا." : "حل أول كويز وهتلاقي مستواك في كل درس هنا."}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
          <LessonList title="أقوى 3 دروس" lessons={top} level="mastered" empty={data.lessons.length ? "مفيش درس فوق 50% لسه" : undefined} />
          <LessonList title="أضعف 3 دروس" lessons={low} level="needs_improvement" />
          <Weeks data={data} />
        </div>
      </section>
    </>
  );
}

function Legend({ color, label, ltr }: { color: string; label: string; ltr?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <i aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />
      {ltr ? <span dir="ltr">{label}</span> : <span>{label}</span>}
    </span>
  );
}

// Status tiles keep their colours in both themes (SPEC §2).
function LessonTile({ lesson }: { lesson: AnalyticsLesson }) {
  const tone = STATUS_COLORS[lessonLevel(lesson.percentage)];
  return (
    <li
      className="rounded-[18px] border p-3.5"
      style={{ background: tone.soft, borderColor: `${tone.solid}40`, color: tone.text }}
      title={`${lesson.correct} صح من ${lesson.total}`}
    >
      <div dir="ltr" className="truncate text-left text-[13px] font-medium">{lesson.title}</div>
      <div className="mt-2.5 flex items-end justify-between">
        <strong className="font-num text-2xl" dir="ltr">{lesson.percentage}%</strong>
        <span className="text-xs opacity-80">{lesson.total} سؤال</span>
      </div>
    </li>
  );
}

function LessonList({ title, lessons, level, empty = "لسه بدري" }: { title: string; lessons: AnalyticsLesson[]; level: "mastered" | "needs_improvement"; empty?: string }) {
  const tone = STATUS_COLORS[level];
  return (
    <div className="rounded-[28px] p-5" style={{ background: tone.soft, color: tone.text }}>
      <h2 className="text-base font-semibold">{title}</h2>
      {lessons.length ? (
        <ul className="mt-1">
          {lessons.map((l) => (
            <li key={l.lesson_id} className="mt-2.5 flex justify-between gap-3 text-sm">
              <bdi dir="ltr" className="truncate">{l.title}</bdi>
              <strong className="font-num" dir="ltr">{l.percentage}%</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2.5 text-sm opacity-80">{empty}</p>
      )}
    </div>
  );
}

function SideCard({ data }: { data: AnalyticsOut }) {
  const advanced = data.stage === "advanced";
  const rows = advanced
    ? (data.advanced?.mocks ?? []).map((m) => ({
        key: m.exam_id,
        name: m.title,
        value: m.scaled != null ? String(m.scaled) : "لسه",
        width: m.scaled != null ? Math.round((m.scaled / (data.advanced?.scaled_max ?? 800)) * 100) : 0,
        good: (m.scaled ?? 0) >= 700,
      }))
    : (data.basics?.sections ?? []).map((s) => {
        const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
        return { key: s.id, name: s.title, value: `${pct}%`, width: pct, good: pct === 100 };
      });

  return (
    <div className="relative min-w-0 overflow-hidden rounded-[28px] bg-deep p-6 text-on-dark lg:col-span-4">
      <div aria-hidden className="pointer-events-none absolute -bottom-[100px] -left-[80px] size-[260px] rounded-full bg-accent opacity-25 blur-[60px]" />
      <h2 className="relative text-[17px] font-semibold">{advanced ? "الموك بتاعتك" : "تقدمك في دروس البيزكس"}</h2>
      {rows.length ? (
        <ul className="relative mt-[18px] flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.key} className="grid grid-cols-[1fr_auto] items-center gap-x-2.5 gap-y-1">
              <bdi dir="ltr" className="truncate text-right text-sm">{r.name}</bdi>
              <strong className="font-num text-lg">{r.value}</strong>
              <div className="col-span-2 h-2 rounded-full bg-on-dark-tint">
                <div className={cn("h-2 rounded-full", r.good ? "bg-success-on-dark" : "bg-on-dark-accent")} style={{ width: `${r.width}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="relative mt-4 text-sm text-on-dark-muted">{advanced ? "لسه مفيش موك منشورة." : "لسه مفيش دروس في البيزكس."}</p>
      )}
      <p className="relative mt-[18px] text-[13px] text-on-dark-accent">{sideNote(data)}</p>
    </div>
  );
}

const WEEK = new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "numeric", timeZone: "UTC" });

function Weeks({ data }: { data: AnalyticsOut }) {
  const heights = weekBars(data.weeks);
  const last = data.weeks.length - 1;
  return (
    <div className={card}>
      <h2 className="text-base font-semibold">نشاطك في آخر 8 أسابيع</h2>
      <ol dir="ltr" className="mt-4 flex h-[110px] items-end gap-2.5" aria-label="عدد الأسئلة كل أسبوع">
        {data.weeks.map((w, i) => {
          const label = `أسبوع ${WEEK.format(new Date(`${w.week_start}T00:00:00Z`))}: ${w.answered} سؤال`;
          return (
            <li key={w.week_start} className="flex h-full flex-1 flex-col justify-end" title={label}>
              <span className="sr-only">{label}</span>
              <div aria-hidden className={cn("w-full rounded-lg", i === last ? "bg-accent" : "bg-accent/35")} style={{ height: `${heights[i]}%` }} />
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-text-muted">عدد الأسئلة اللي حلّيتها كل أسبوع</p>
    </div>
  );
}
