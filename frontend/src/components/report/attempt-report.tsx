"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { insights, type InsightTone } from "@/lib/report";
import type { AttemptReport } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LessonRadar, ResultDonut, ScoreCard } from "./report-charts";
import { ReportHero } from "./report-hero";
import { AllLessons, BestWorst, PerformanceSummary, ToImprove } from "./report-lessons";
import { AnswerReview } from "./report-review";

const INSIGHT: Record<InsightTone, string> = {
  info: "bg-info-soft text-info-fg",
  success: "bg-success-soft text-success-fg",
  danger: "bg-danger-soft text-danger-fg",
  violet: "bg-violet-soft text-violet-fg",
};

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-[34px]">
      {title ? <h2 className="mb-3.5 text-[22px] font-bold">{title}</h2> : null}
      {children}
    </section>
  );
}

/** SPEC §6.4 / design Result, in the spec's order. `audience` only changes what links where. */
export function AttemptReportView({ report, brand, audience }: { report: AttemptReport; brand: string; audience: "student" | "admin" }) {
  return (
    <div className="pb-16">
      <ReportHero report={report} brand={brand} canShare={audience === "student"} />

      <Section title="أهم الملاحظات">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {insights(report).map((i) => (
            <div key={i.text} className={cn("flex items-center gap-3 rounded-[20px] px-[18px] py-4 text-[15px]", INSIGHT[i.tone])}>
              <span aria-hidden className="size-2.5 flex-none rounded-full bg-current" />
              <bdi>{i.text}</bdi>
            </div>
          ))}
        </div>
      </Section>

      {report.exam_kind === "practice" && audience === "student" ? (
        <section className="mt-4">
          <Link href="/mistakes" className="ds-press flex items-center gap-3.5 rounded-[20px] border border-accent/30 bg-primary-soft px-[18px] py-3.5">
            <span className="flex-1 text-[15px]">كل سؤال تحله صح مرتين في المراجعة بيخرج من «أخطائي» لوحده.</span>
            <span className="text-sm text-accent">ارجع لأخطائي ←</span>
          </Link>
        </section>
      ) : null}

      {report.mistakes_added > 0 ? (
        <section className="mt-4">
          {audience === "student" ? (
            <Link href="/mistakes" className="ds-press flex items-center gap-3.5 rounded-[20px] border border-accent/30 bg-primary-soft px-[18px] py-3.5">
              <MistakesText count={report.mistakes_added} />
              <span className="text-sm text-accent">راجعهم ←</span>
            </Link>
          ) : (
            <div className="flex items-center gap-3.5 rounded-[20px] border border-accent/30 bg-primary-soft px-[18px] py-3.5">
              <MistakesText count={report.mistakes_added} />
            </div>
          )}
        </section>
      ) : null}

      <Section title="التحليلات">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <ResultDonut correct={report.correct} wrong={report.wrong} skipped={report.skipped} />
          <LessonRadar lessons={report.lessons} />
          <ScoreCard report={report} />
        </div>
      </Section>

      <Section>
        <BestWorst lessons={report.lessons} />
      </Section>

      <Section title="ملخص الأداء">
        <PerformanceSummary lessons={report.lessons} />
      </Section>

      <Section title="دروس محتاج تحسّنها">
        <ToImprove lessons={report.lessons} />
      </Section>

      <Section>
        <AllLessons lessons={report.lessons} />
      </Section>

      <Section title="راجع إجاباتك">
        <AnswerReview questions={report.questions} />
      </Section>
    </div>
  );
}

function MistakesText({ count }: { count: number }) {
  return (
    <>
      <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-accent font-num font-bold text-on-accent">{count}</span>
      <span className="flex-1 text-[15px]">
        <strong>{count} أسئلة غلطت فيهم اتضافوا لـ «أخطائي»</strong>
        <span className="block text-xs text-text-muted">حلهم تاني في كويز مراجعة لحد ما تقفلهم</span>
      </span>
    </>
  );
}
