"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useChild } from "@/components/parent/parent-shell";
import { ErrorState } from "@/components/ui/error-state";
import { useParentReport } from "@/hooks/use-parent";
import { api, ApiError, saveBlob } from "@/lib/api";
import { dayLabel } from "@/lib/parent";
import { averageLabel, averageText, monthOptions, previousMonth } from "@/lib/reports";
import { lessonLevel } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

const TONE = { mastered: "bg-success-soft text-success-fg", needs_work: "bg-warning-soft text-warning-fg", needs_improvement: "bg-danger-soft text-danger-fg" } as const;
const NOTE_DAY = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });

/** بوابة ولي الأمر · التقارير: the monthly report (attendance, grades, the teacher's shared notes) + PDF. */
export default function ParentReportsPage() {
  const o = useChild();
  const months = monthOptions().slice(0, 6);
  const [month, setMonth] = useState(() => previousMonth());
  const { data: r, error, refetch } = useParentReport(o.child.id, month);
  const [downloading, setDownloading] = useState(false);

  async function download() {
    setDownloading(true);
    try {
      const { blob, filename } = await api.getBlob(`/parent/report.pdf?child_id=${o.child.id}&month=${month}`);
      saveBlob(blob, filename || `report-${month}.pdf`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "تعذر تحميل التقرير");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <h1 className="mt-4 text-[20px] font-bold">تقارير {o.child.full_name.trim().split(/\s+/)[0]}</h1>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="الشهر">
        {months.map((m, i) => (
          <button
            key={m.value}
            type="button"
            role="tab"
            aria-selected={m.value === month}
            onClick={() => setMonth(m.value)}
            className={cn("h-9 flex-none rounded-full border px-3.5 text-[13px]", m.value === month ? "border-accent bg-deep text-on-dark" : "border-border bg-surface")}
          >
            {i === 0 ? `${m.label.split(" ")[0]} (لحد النهارده)` : m.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="mt-4"><ErrorState message={error instanceof ApiError ? error.message : "تعذر تحميل التقرير"} onRetry={() => refetch()} /></div>
      ) : !r ? (
        <div className="mt-3 h-[260px] animate-pulse rounded-[24px] bg-surface-2" aria-busy="true" />
      ) : (
        <>
          <section className="ds-rise mt-3 rounded-[24px] border border-border bg-surface p-4">
            <div className="flex items-center gap-3">
              <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-deep font-num text-[11px] font-bold text-on-dark">PDF</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">تقرير {months.find((m) => m.value === month)?.label.split(" ")[0]}</span>
                <span className="block text-xs text-text-muted">الحضور والدرجات وملاحظات الدكتورة</span>
              </span>
              <button type="button" onClick={download} disabled={downloading} aria-label="تحميل التقرير PDF" className="ds-press flex size-10 items-center justify-center rounded-xl border border-border disabled:opacity-60">
                <Download size={18} aria-hidden />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-success-soft p-2.5">
                <div className="text-[11px] text-success-fg">الحضور</div>
                <div className="font-num text-lg font-bold text-success-fg" dir="ltr">{r.sessions ? `${r.attended} / ${r.sessions}` : "—"}</div>
              </div>
              <div className="rounded-2xl bg-primary-soft p-2.5">
                <div className="text-[11px] text-accent-fg">{averageLabel(r)}</div>
                <div className="font-num text-lg font-bold text-accent-fg" dir="ltr">{averageText(r)}</div>
              </div>
              <div className="rounded-2xl bg-violet-soft p-2.5">
                <div className="text-[11px] text-violet-fg">الترتيب</div>
                <div className="font-num text-lg font-bold text-violet-fg" dir="ltr">{r.rank ? `${r.rank} / ${r.rank_of}` : "—"}</div>
              </div>
            </div>
            <p className="mt-3 text-sm leading-[1.9]">{r.summary}</p>
          </section>

          {r.exams.length ? (
            <section className="mt-3 rounded-[24px] border border-border bg-surface p-4">
              <h2 className="text-[15px] font-semibold">امتحانات الشهر</h2>
              <ul>
                {r.exams.map((e, i) => (
                  <li key={i} className="flex items-center gap-3 border-b border-border py-3 last:border-b-0">
                    <span className={cn("flex size-11 flex-none items-center justify-center rounded-[14px] font-num text-[13px] font-bold", TONE[lessonLevel(e.percentage)])} dir="ltr">{e.percentage}%</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{e.title}</span>
                      <span className="block text-xs text-text-muted">{dayLabel(e.submitted_at)}</span>
                    </span>
                    <strong className="font-num" dir="ltr">{e.scaled ?? `${e.score_points} / ${e.total_points}`}</strong>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {r.notes.length ? (
            <section className="mt-3 rounded-[24px] bg-primary-soft p-4">
              <h2 className="text-xs font-semibold text-accent-fg">ملاحظات الدكتورة</h2>
              {r.notes.map((n, i) => (
                <p key={i} className="mt-2 whitespace-pre-line text-sm leading-[1.8]">
                  <span className="text-xs text-text-muted">{NOTE_DAY.format(new Date(n.created_at))} · </span>{n.body}
                </p>
              ))}
            </section>
          ) : null}
        </>
      )}
    </>
  );
}
