"use client";

import Image from "next/image";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { examSubtitle } from "@/lib/exam-runner";
import { badges, bigScore, gradeWord, shareText, stickerText, type BadgeTone } from "@/lib/report";
import type { AttemptReport } from "@/lib/types";
import { cn } from "@/lib/utils";

// The header card is dark in both modes, so its badge colours are fixed (design Result).
const BADGE: Record<BadgeTone, string> = {
  gold: "border-[rgb(242_196_107/0.4)] bg-[rgb(242_196_107/0.15)] text-[#F7D58A]",
  violet: "border-[rgb(199_125_219/0.4)] bg-[rgb(199_125_219/0.15)] text-[#E4BDF0]",
  sky: "border-[rgb(154_216_245/0.4)] bg-[rgb(154_216_245/0.14)] text-[#BFE6F8]",
  mint: "border-[rgb(126_224_176/0.4)] bg-[rgb(126_224_176/0.14)] text-[#9BEBC4]",
  pink: "border-[rgb(243_182_198/0.4)] bg-[rgb(243_182_198/0.14)] text-[#F7C9D6]",
  rose: "border-[rgb(255_177_177/0.4)] bg-[rgb(255_177_177/0.14)] text-[#FFC9C9]",
};

const dateFmt = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long", year: "numeric" });

function Ring({ pct }: { pct: number }) {
  const r = 86;
  const c = 2 * Math.PI * r;
  return (
    <div className="ds-rise relative size-[200px] flex-none">
      <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden>
        <circle cx="100" cy="100" r={r} fill="none" stroke="rgb(252 239 243 / 0.12)" strokeWidth="14" />
        <circle cx="100" cy="100" r={r} fill="none" stroke="var(--accent)" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <strong className="font-num text-[46px] leading-none">{pct}%</strong>
        <span className="mt-1 text-[13px] text-on-dark-accent">{gradeWord(pct)}</span>
      </div>
    </div>
  );
}

export function ReportHero({ report, brand, canShare }: { report: AttemptReport; brand: string; canShare: boolean }) {
  const big = bigScore(report);
  const earned = badges(report);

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
    <section className="ds-rise relative overflow-hidden rounded-[36px] bg-deep px-6 py-8 text-on-dark sm:px-10 sm:py-9">
      <div aria-hidden className="absolute -left-[140px] -top-[220px] size-[520px] rounded-full bg-accent opacity-[0.28] blur-[80px]" />
      <div aria-hidden className="absolute -bottom-[200px] right-[30%] size-[300px] rounded-full bg-[#8B3A8F] opacity-40 blur-[70px]" />
      <div className="relative flex flex-wrap items-center gap-9">
        <Ring pct={report.percentage} />
        <div className="min-w-0 flex-[1_1_460px]">
          <div className="text-sm text-on-dark-accent">{examSubtitle(report.course_stage, report.exam_kind)}</div>
          <h1 className="mb-3.5 mt-1 text-[26px] font-bold sm:text-[30px]">
            <bdi>{report.exam_title}</bdi>
          </h1>
          {earned.length ? (
            <div className="flex flex-wrap gap-2">
              {earned.map((b) => (
                <span key={b.text} dir="ltr" className={cn("rounded-full border px-3.5 py-[7px] text-[13px]", BADGE[b.tone])}>
                  {b.text}
                </span>
              ))}
            </div>
          ) : null}
          <div className="mt-[18px] flex flex-wrap items-baseline gap-2.5">
            <strong dir="ltr" className="font-num text-[60px] leading-none sm:text-[72px]">
              {big.num}
              <span className="text-[26px] text-on-dark-muted">{big.of}</span>
            </strong>
            <span className="ms-2 text-[13px] text-on-dark-accent">{big.caption}</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
            <span className="rounded-full bg-[rgb(126_224_176/0.14)] px-3.5 py-[7px] text-[#9BEBC4]">{report.correct} صح</span>
            <span className="rounded-full bg-[rgb(255_123_123/0.14)] px-3.5 py-[7px] text-[#FFB1B1]">{report.wrong} غلط</span>
            <span className="rounded-full bg-on-dark-tint px-3.5 py-[7px] text-on-dark-muted">{report.skipped} متروك</span>
            <span className="rounded-full bg-on-dark-tint px-3.5 py-[7px] text-on-dark-muted">
              {report.total} سؤال{report.submitted_at ? ` · ${dateFmt.format(new Date(report.submitted_at))}` : ""}
            </span>
          </div>
        </div>
        <div className="flex flex-none flex-col items-center gap-3.5 max-sm:w-full">
          <div className="relative size-[150px] overflow-hidden rounded-full border-4 border-on-dark bg-accent">
            <Image src="/dr-soad.png" alt={brand} width={180} height={234} loading="eager" className="-ms-[15px] mt-1.5 w-[180px] max-w-none" />
          </div>
          <span className="-rotate-3 rounded-full bg-on-dark px-4 py-2 text-[15px] font-bold text-deep">{stickerText(report.percentage)}</span>
          {canShare ? (
            <button type="button" onClick={share} className="ds-press flex h-11 items-center gap-2 rounded-full border border-[rgb(243_182_198/0.4)] px-[18px] text-sm">
              <Share2 size={15} aria-hidden /> شارك نتيجتك
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
