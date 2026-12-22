import Link from "next/link";
import { Play } from "lucide-react";
import { cardView, coverGradient } from "@/lib/lessons";
import type { LessonCard } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One lesson as a notebook (design v2 Lessons.dc.html): new, in progress (ribbon), or watched (stamp). */
export function NotebookCard({ card, gain, index }: { card: LessonCard; gain: number | null; index: number }) {
  const v = cardView(card, gain);
  const done = card.state === "done";
  return (
    <article className="ds-card-rise flex justify-center" style={{ animationDelay: `${Math.min(index, 12) * 0.05}s` }}>
      <Link href={`/lessons/${card.id}`} aria-label={v.buttonAria} className="ds-nb relative block h-[352px] w-full max-w-[330px] rounded-2xl text-right">
        {v.ribbon ? (
          <span aria-hidden className="ds-nb-ribbon absolute -bottom-5 left-[46px] h-[60px] w-[22px] bg-[#D7F171] [clip-path:polygon(0_0,100%_0,100%_100%,50%_80%,0_100%)]" />
        ) : null}
        <span aria-hidden className="absolute bottom-0 left-0 right-4 top-2.5 rounded-[16px_6px_6px_16px] bg-[var(--nb-paper-2)] shadow-[0_12px_20px_rgb(42_11_46/0.24)]" />
        <span aria-hidden className="ds-nb-lines absolute bottom-[5px] left-[5px] right-4 top-1.5 flex flex-col items-end justify-center gap-2 rounded-[15px_6px_6px_15px] pl-4 text-[#210A28]">
          <span className="grid size-[58px] place-items-center rounded-full bg-[#210A28] text-[#D7F171]"><Play size={26} fill="currentColor" /></span>
          <span className="w-[58px] text-center text-xs font-semibold">{card.duration_minutes} دقيقة</span>
        </span>

        <span className="ds-nb-cover absolute bottom-2.5 left-2.5 right-4 top-0 flex flex-col overflow-hidden rounded-[16px_6px_6px_16px] py-4 pl-4 pr-[34px] text-white shadow-[inset_0_2px_0_rgb(255_255_255/0.26),inset_-16px_0_18px_-12px_rgb(0_0_0/0.4)]" style={{ background: coverGradient(card.number) }}>
          <span aria-hidden dir="ltr" className="absolute left-3.5 top-[-10px] font-num text-[150px] font-bold leading-none text-white/20">{card.number}</span>
          <span aria-hidden className="ds-nb-holes absolute bottom-[18px] right-2 top-[18px] w-2.5" />
          {v.tag ? (
            <span
              className={cn(
                "relative flex min-h-[34px] items-center self-start rounded-[11px] border-2 px-3 text-sm font-bold",
                done ? "-rotate-6 border-dashed border-white/90 bg-transparent text-white" : "border-[#D7F171] bg-[#D7F171] text-[#210A28]",
              )}
            >
              {v.tag}
            </span>
          ) : null}
          <span className="relative mt-auto flex -rotate-[1.2deg] flex-col gap-[5px] rounded-[10px] bg-[var(--nb-paper)] px-3.5 pb-3 pt-2.5 text-[#210A28] shadow-[0_3px_0_rgb(0_0_0/0.2)]">
            <span dir="ltr" className="truncate text-right text-[26px] font-bold leading-tight">{v.heading}</span>
            {v.topic ? <span dir="ltr" className="truncate text-right text-sm font-semibold">{v.topic}</span> : null}
            <span className="flex justify-between gap-2 border-t border-dashed border-[#B9AAC2] pt-1.5 text-[13px] text-[#5E4666]">
              <span>{card.duration_minutes} دقيقة</span>
              <span>{v.state}</span>
            </span>
            <span role="img" aria-label={v.progressAria} className="block h-1.5 overflow-hidden rounded-[3px] bg-[#E4DCEB]">
              <span className="block h-full rounded-[3px] bg-[#5B1F66]" style={{ width: `${card.percent}%` }} />
            </span>
          </span>
          <span
            className={cn(
              "relative mt-3 flex min-h-12 items-center justify-center rounded-[14px] border-2 text-base font-bold",
              done ? "border-white/80 bg-transparent text-white" : "border-[#D7F171] bg-[#D7F171] text-[#210A28]",
            )}
          >
            {v.button}
          </span>
        </span>
        <span aria-hidden className="ds-nb-spiral absolute bottom-7 right-[3px] top-[18px] w-7 rounded" />
      </Link>
    </article>
  );
}
