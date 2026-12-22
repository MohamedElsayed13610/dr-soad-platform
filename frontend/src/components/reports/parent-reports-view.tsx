"use client";

import { FileText, MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api, ApiError, saveBlob } from "@/lib/api";
import { averageLabel, averageText, monthLabel, type ParentReports } from "@/lib/reports";
import { cn } from "@/lib/utils";
import { monthlyReportMessage, waLink } from "@/lib/whatsapp";

/** تقرير ولي الأمر (design Admin-Reports): a preview of the picked student's month, and one
 * WhatsApp button per parent with the month's summary (and the portal link when it's on). */
export function ParentReportsView({ data, brand }: { data: ParentReports; brand: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [downloading, setDownloading] = useState(false);
  const row = data.rows.find((r) => r.report.student_id === picked) ?? data.rows[0];
  if (!row) return <p className="mt-4 rounded-[26px] border border-border bg-surface p-[22px] text-sm text-text-muted">مفيش طلبة في الجروب.</p>;
  const r = row.report;
  const month = monthLabel(data.month);
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/parent/reports`;

  async function downloadPdf() {
    setDownloading(true);
    try {
      const { blob, filename } = await api.getBlob(`/admin/reports/parent-reports/${r.student_id}.pdf?month=${data.month}`);
      saveBlob(blob, filename || `report-${data.month}.pdf`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "تعذر تحميل التقرير");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="ds-rise mt-4 flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-[1_1_420px] rounded-[26px] border border-border bg-surface p-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-primary-soft text-accent-fg"><FileText size={20} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="text-base font-bold">تقرير {month.split(" ")[0]} · {r.full_name}</div>
            <div className="text-xs text-text-muted" dir="ltr" style={{ textAlign: "right" }}>{[brand, r.course_title].filter(Boolean).join(" · ")}</div>
          </div>
          <button type="button" onClick={downloadPdf} disabled={downloading} className="ds-press h-9 rounded-xl border border-border px-3 text-xs disabled:opacity-60">
            {downloading ? "بيتحمّل…" : "PDF"}
          </button>
        </div>
        <div className="mt-[18px] grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-success-soft p-3">
            <div className="text-[11px] text-success-fg">الحضور</div>
            <div className="font-num text-[22px] font-bold text-success-fg" dir="ltr" style={{ textAlign: "right" }}>{r.sessions ? `${r.attended} / ${r.sessions}` : "—"}</div>
          </div>
          <div className="rounded-2xl bg-primary-soft p-3">
            <div className="text-[11px] text-accent-fg">{averageLabel(r)}</div>
            <div className="font-num text-[22px] font-bold text-accent-fg" dir="ltr" style={{ textAlign: "right" }}>{averageText(r)}</div>
          </div>
          <div className="rounded-2xl bg-violet-soft p-3">
            <div className="text-[11px] text-violet-fg">الترتيب</div>
            <div className="font-num text-[22px] font-bold text-violet-fg" dir="ltr" style={{ textAlign: "right" }}>{r.rank ? `${r.rank} / ${r.rank_of}` : "—"}</div>
          </div>
        </div>
        <p className="mt-3.5 text-sm leading-[1.9] text-text-muted">{r.summary}</p>
        {r.notes.length ? (
          <div className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] leading-[1.8]">
            <div className="text-xs font-semibold text-accent-fg">ملاحظات الدكتورة اللي هتظهر لولي الأمر</div>
            {r.notes.map((n, i) => <p key={i} className="mt-1 whitespace-pre-line">{n.body}</p>)}
          </div>
        ) : null}
      </div>

      <div className="min-w-[280px] flex-[0_1_340px] rounded-[26px] bg-primary-soft p-5">
        <div className="text-[15px] font-semibold">ابعتي لأولياء الأمور</div>
        <div className="mt-1 text-xs leading-[1.7] text-text-muted">كل زرار بيفتح واتساب ولي الأمر برسالة فيها ملخص الشهر ولينك التقرير. التقرير كمان بيظهر في البوابة.</div>
        <ul className="mt-3 flex flex-col gap-1.5">
          {data.rows.map((p) => {
            const m = p.report;
            const href = waLink(p.guardian_phone, monthlyReportMessage({
              child: m.full_name, month, attendance: m.sessions ? `${m.attended} / ${m.sessions}` : "—",
              averageLabel: averageLabel(m), average: averageText(m), summary: m.summary, link: p.portal ? link : null, brand,
            }));
            const on = m.student_id === r.student_id;
            return (
              <li key={m.student_id} className={cn("flex items-center gap-2.5 rounded-[14px] bg-surface px-2.5 py-2", on && "ring-2 ring-accent")}>
                <button type="button" onClick={() => setPicked(m.student_id)} className="min-w-0 flex-1 truncate text-right text-[13px]" aria-pressed={on}>
                  {m.full_name}
                </button>
                <span className={cn("text-[11px]", p.opened ? "text-success-fg" : "text-text-muted")}>{p.opened ? "اتفتح" : p.portal ? "لسه" : "مفيش بوابة"}</span>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" aria-label={`واتساب ولي أمر ${m.full_name}`} className={cn("ds-press flex size-[34px] items-center justify-center rounded-[10px]", p.opened ? "bg-success-soft text-[#128C4B]" : "bg-[#128C4B] text-white")}>
                    <MessageCircle size={16} aria-hidden />
                  </a>
                ) : (
                  <span className="text-[11px] text-text-subtle" title="مفيش رقم لولي الأمر">—</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
