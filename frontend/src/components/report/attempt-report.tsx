"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { byDifficulty, byTopic, reportNotes, resultBarLabel, resultParts, scaledBlock, type ReportAudience, type Share } from "@/lib/report";
import type { AttemptReport } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ReportHero } from "./report-hero";
import { AnswerReview } from "./report-review";
import { ScaledScore } from "./scaled-score";

function Panel({ title, aside, className, children }: { title: string; aside?: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-[24px] border border-border bg-surface p-[18px] shadow-[var(--shadow-1)] sm:p-[22px]", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-normal">{title}</h2>
        {aside ? <span className="text-[13px] text-text-muted">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** One page, in the design's order (PHASE-R R6, D9; design v2 Exams `report`): the paper → a mock's
 *  scaled score → «أهم الملاحظات» → «صح وغلط» with «بالصعوبة» → the level in each part of the lesson →
 *  every question. `audience` only changes the wording and what links where. */
export function AttemptReportView({ report, brand, audience }: { report: AttemptReport; brand: string; audience: ReportAudience }) {
  const own = audience === "student";
  const scaled = scaledBlock(report);
  const levels = byDifficulty(report.questions);
  const parts = resultParts(report);

  return (
    <div className="flex flex-col gap-4 pb-16">
      <ReportHero report={report} brand={brand} audience={audience} />
      {scaled ? <ScaledScore block={scaled} /> : null}

      <Panel title="أهم الملاحظات">
        <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
          {reportNotes(report).map((n) => (
            <div key={n.title} className="rounded-2xl border-s-[6px] bg-surface-2 p-3.5" style={{ borderInlineStartColor: n.fill }}>
              <strong className="block text-[15px]">{n.title}</strong>
              <span className="text-sm text-text-muted">
                {n.text}
                {n.name ? (
                  <>
                    {" في "}
                    <bdi dir="ltr">{n.name}</bdi>
                  </>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      </Panel>

      {report.exam_kind === "practice" && own ? (
        <Link href="/mistakes" className="ds-press flex items-center gap-3.5 rounded-[20px] border border-accent/30 bg-primary-soft px-[18px] py-3.5">
          <span className="flex-1 text-[15px]">كل سؤال تحله صح مرتين في المراجعة بيخرج من «أخطائي» لوحده.</span>
          <span className="text-sm font-semibold">ارجع لأخطائي ←</span>
        </Link>
      ) : null}
      {report.mistakes_added > 0 ? (
        own ? (
          <Link href="/mistakes" className="ds-press flex items-center gap-3.5 rounded-[20px] border border-accent/30 bg-primary-soft px-[18px] py-3.5">
            <MistakesText count={report.mistakes_added} />
            <span className="text-sm font-semibold">راجعهم ←</span>
          </Link>
        ) : (
          <div className="flex items-center gap-3.5 rounded-[20px] border border-accent/30 bg-primary-soft px-[18px] py-3.5">
            <MistakesText count={report.mistakes_added} />
          </div>
        )
      ) : null}

      <div className="flex flex-wrap gap-4">
        <Panel title="صح وغلط" className="flex-[1_1_320px]">
          <div role="img" aria-label={resultBarLabel(report)} className="flex h-11 gap-[5px]">
            {parts.filter((p) => p.count > 0).map((p) => (
              <span key={p.key} className="ds-grow min-w-0 rounded-xl" style={{ flex: `${p.count} 1 0`, background: p.fill }} />
            ))}
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2">
            {parts.map((p) => (
              <div key={p.key} className="rounded-[14px] bg-surface-2 px-1.5 py-2.5 text-center">
                <dt className="flex items-center justify-center gap-1.5 text-[13px] text-text-muted">
                  <span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: p.fill }} />
                  {p.name}
                </dt>
                <dd dir="ltr" className="mt-0.5 font-num text-[28px] font-bold">{p.count}</dd>
              </div>
            ))}
          </dl>
          {levels.length ? (
            <>
              <h3 className="mb-2 mt-[18px] text-[15px] font-semibold text-text-muted">بالصعوبة</h3>
              <div className="flex flex-col gap-2">
                {levels.map((l) => (
                  <div key={l.name} className="grid grid-cols-[62px_minmax(0,1fr)_58px] items-center gap-2.5 text-sm">
                    <span>{l.name}</span>
                    <Bar share={l} className="h-2.5" />
                    <strong className="text-left font-num">{l.value}</strong>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </Panel>

        <Panel title={own ? "مستواك في أجزاء الدرس" : "المستوى في أجزاء الدرس"} className="flex-[1.3_1_380px]">
          <p className="-mt-1.5 mb-3 text-[13px] text-text-muted">أخضر 80% وأكتر، أصفر من 50%، أحمر أقل من 50%</p>
          <div className="flex flex-col gap-3">
            {byTopic(report.lessons).map((t) => (
              <div key={t.name}>
                <div className="flex justify-between gap-2.5 text-[15px]">
                  <span dir="ltr" className="min-w-0 font-semibold">{t.name}</span>
                  <strong className="flex-none font-num">{t.value}</strong>
                </div>
                <Bar share={t} className="mt-[5px] h-3.5" min />
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title={own ? "راجع إجاباتك" : "الإجابات"} aside="كل الأسئلة هنا، والغلط معاه شرحه">
        <AnswerReview questions={report.questions} />
      </Panel>
    </div>
  );
}

function Bar({ share, className, min }: { share: Share; className: string; min?: boolean }) {
  return (
    <span aria-hidden className={cn("block overflow-hidden rounded-full bg-surface-2", className)}>
      <span
        className={cn("ds-grow block h-full rounded-full", min && share.percent > 0 && "min-w-3.5")}
        style={{ width: `${share.percent}%`, background: share.fill }}
      />
    </span>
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
