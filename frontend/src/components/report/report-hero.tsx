"use client";

import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { morphHero, morphName } from "@/lib/motion";
import { examKindColor, scoreFill } from "@/lib/objects";
import { bigNumber, reportDate, reportFacts, reportLevel, reportTitle, shareText, type ReportAudience } from "@/lib/report";
import type { AttemptReport } from "@/lib/types";

/** The report's paper (design v2 Exams `report`): title, a line for her, time / rank / group
 *  average, and the big number with its level. The handed-in paper on the list grows into it. */
export function ReportHero({ report, brand, audience }: { report: AttemptReport; brand: string; audience: ReportAudience }) {
  const level = reportLevel(report.percentage);
  const big = bigNumber(report);
  const facts = reportFacts(report, audience);
  const title = reportTitle(report);

  async function share() {
    const text = shareText(report, brand);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success("اتنسخت نتيجتك، الصقها في أي مكان");
    } catch {
      // closed the share sheet, or clipboard blocked: nothing to do
    }
  }

  return (
    <section
      ref={morphHero(morphName("report", report.attempt_id))}
      aria-label={title}
      className="flex flex-wrap items-center gap-[22px] rounded-[18px] border-t-[14px] bg-obj-paper p-[22px] text-obj-paper-ink shadow-[var(--fsh),-8px_9px_0_-2px_var(--obj-paper-2)] sm:p-[26px]"
      style={{ borderTopColor: examKindColor(report.exam_kind === "mock" ? "mock" : "quiz") }}
    >
      <div className="min-w-0 flex-[1_1_300px]">
        <span className="text-sm text-obj-paper-muted">{reportDate(report)}</span>
        <h1 dir="ltr" className="mb-2 mt-1 text-right font-display text-[32px] font-normal leading-[1.2] sm:text-[40px]">{title}</h1>
        {audience === "student" ? <p className="mb-3.5 font-hand text-lg font-semibold leading-[1.8]">{level.note}</p> : null}
        {facts.length ? (
          <dl className="flex flex-wrap gap-2">
            {facts.map((f) => (
              <div key={f.name} className="rounded-[13px] bg-obj-paper-track px-3.5 py-2">
                <dt className="text-xs text-obj-paper-muted">{f.name}</dt>
                <dd dir="auto" className="text-base font-bold">{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {audience === "student" ? (
          <button
            type="button"
            onClick={share}
            className="ds-press mt-3.5 inline-flex min-h-10 items-center gap-2 rounded-full border-2 border-obj-paper-line px-4 text-sm font-semibold"
          >
            <Share2 size={15} aria-hidden /> شارك نتيجتك
          </button>
        ) : null}
      </div>
      <div className="mx-auto flex-none text-center">
        <strong dir="ltr" className="block font-num text-[88px] font-bold leading-none tracking-[-4px] sm:text-[110px]">
          {big.num}
          {big.of ? <span className="text-[26px] tracking-normal text-obj-paper-muted">{big.of}</span> : null}
        </strong>
        <span className="mt-1.5 inline-block rounded-[11px] px-4 py-1 font-bold" style={{ background: scoreFill(report.percentage) }}>
          {level.word}
        </span>
      </div>
    </section>
  );
}
