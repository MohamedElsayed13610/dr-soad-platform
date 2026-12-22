"use client";

import { bestAndWorst, correctOf, groupByLevel, lessonCells, level, LEVEL_LABEL, rightWrong, toImprove, type Level } from "@/lib/report";
import type { ReportLesson } from "@/lib/types";
import { cn } from "@/lib/utils";

const LEVEL: Record<Level, { fg: string; soft: string; line: string; bar: string; chip: string }> = {
  mastered: { fg: "text-success-fg", soft: "bg-success-soft", line: "border-success-fg/20", bar: "bg-res-correct", chip: "bg-success-soft" },
  work: { fg: "text-warning-fg", soft: "bg-warning-soft", line: "border-warning-fg/20", bar: "bg-[#E9A23B]", chip: "bg-warning-soft" },
  improve: { fg: "text-danger-fg", soft: "bg-danger-soft", line: "border-danger-fg/20", bar: "bg-res-wrong", chip: "bg-danger-soft" },
};

const card = "rounded-[28px] border border-border bg-surface p-6";

function Bars({ title, tone, lessons }: { title: string; tone: "good" | "bad"; lessons: ReportLesson[] }) {
  return (
    <div className={card}>
      <div className={cn("text-[13px] font-bold", tone === "good" ? "text-success-fg" : "text-danger-fg")}>{title}</div>
      {lessons.length ? (
        <div className="mt-4 flex flex-col gap-2.5">
          {lessons.map((l) => (
            <div key={l.key} className="grid grid-cols-[minmax(0,150px)_1fr_48px] items-center gap-2.5 text-[13px]">
              <span dir="ltr" title={l.name} className="truncate text-left">{l.name}</span>
              <div className="h-[22px] rounded-lg bg-surface-2">
                <div className={cn("h-[22px] rounded-lg", tone === "good" ? "bg-res-correct" : "bg-res-wrong ds-hatch")} style={{ width: `${Math.max(l.percentage, 2)}%` }} />
              </div>
              <strong className={cn("font-num", tone === "good" ? "text-success-fg" : "text-danger-fg")}>{l.percentage}%</strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-text-muted">{tone === "good" ? "لسه مفيش درس وصل 60%." : "مفيش ولا درس تحت 60% 👏"}</p>
      )}
    </div>
  );
}

export function BestWorst({ lessons }: { lessons: ReportLesson[] }) {
  const { best, worst } = bestAndWorst(lessons);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Bars title="أقوى الدروس · 60% وأكتر" tone="good" lessons={best} />
      <Bars title="أضعف الدروس · أقل من 60%" tone="bad" lessons={worst} />
    </div>
  );
}

const SUMMARY: { key: Level; title: string }[] = [
  { key: "mastered", title: "Mastered · 80%+" },
  { key: "work", title: "Needs work · 50–79%" },
  { key: "improve", title: "Needs improvement · أقل من 50%" },
];

export function PerformanceSummary({ lessons }: { lessons: ReportLesson[] }) {
  const groups = groupByLevel(lessons);
  return (
    <div className="grid gap-3.5 md:grid-cols-3">
      {SUMMARY.map(({ key, title }) => (
        <div key={key} className={cn("rounded-[26px] border p-5", LEVEL[key].soft, LEVEL[key].line)}>
          <div className={cn("font-bold", LEVEL[key].fg)}>{title}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {groups[key].length ? (
              groups[key].map((l) => (
                <span key={l.key} dir="ltr" className={cn("rounded-full bg-surface/60 px-3 py-1.5 text-[13px]", LEVEL[key].fg)}>{l.name}</span>
              ))
            ) : (
              <span className="text-[13px] text-text-muted">—</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ToImprove({ lessons }: { lessons: ReportLesson[] }) {
  const list = toImprove(lessons);
  if (!list.length) return <p className="text-sm text-text-muted">كل الدروس 100% — مفيش حاجة محتاجة تحسين.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {list.map((l) => {
        const t = LEVEL[level(l.percentage)];
        return (
          <div key={l.key} className={cn("rounded-[22px] border px-5 py-[18px]", t.soft, t.line)}>
            <div className="flex items-center justify-between gap-3">
              <strong dir="ltr" className="truncate text-base">{l.name}</strong>
              <strong className={cn("font-num", t.fg)}>{l.percentage}%</strong>
            </div>
            <div className="mb-2 mt-3 h-2 rounded-full bg-text/10">
              <div className={cn("h-2 rounded-full", t.bar)} style={{ width: `${Math.max(l.percentage, 2)}%` }} />
            </div>
            <div className="flex justify-between text-[13px] text-text-muted">
              <span dir="ltr" className="font-num">{l.correct} / {l.total}</span>
              <span>{rightWrong(l)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function AllLessons({ lessons }: { lessons: ReportLesson[] }) {
  const groups = groupByLevel(lessons);
  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-bold">كل الدروس</h2>
          <div className="mt-1 text-[13px] text-text-muted">كل خانة في الشريط = سؤال</div>
        </div>
        <div dir="ltr" className="flex flex-wrap gap-1.5 text-xs">
          {SUMMARY.map(({ key }) => (
            <span key={key} className={cn("rounded-full px-3 py-[5px]", LEVEL[key].soft, LEVEL[key].fg)}>
              {groups[key].length} {LEVEL_LABEL[key]}
            </span>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {lessons.map((l) => {
          const lv = level(l.percentage);
          const t = LEVEL[lv];
          return (
            <div key={l.key} className="relative overflow-hidden rounded-[22px] border border-border bg-surface p-4">
              <div aria-hidden className={cn("absolute -left-[34px] -top-[44px] size-[110px] rounded-full", t.soft)} />
              <div className="relative flex items-start justify-between gap-2">
                <strong className={cn("font-num text-[28px] leading-none", t.fg)}>{l.percentage}%</strong>
                <span dir="ltr" className={cn("rounded-full px-2.5 py-[3px] text-[11px]", t.soft, t.fg)}>{LEVEL_LABEL[lv]}</span>
              </div>
              <div dir="ltr" title={l.name} className="relative mt-3 truncate text-right text-sm font-semibold">{l.name}</div>
              <div className="relative mt-2.5 flex gap-[3px]" role="img" aria-label={correctOf(l)}>
                {lessonCells(l).map((cell, i) => (
                  <span key={i} className={cn("h-2.5 flex-1 rounded", cell === "correct" ? "bg-res-correct" : "bg-res-wrong-soft")} />
                ))}
              </div>
              <div className="relative mt-2 text-xs text-text-muted">{correctOf(l)}</div>
            </div>
          );
        })}
      </div>
    </>
  );
}
