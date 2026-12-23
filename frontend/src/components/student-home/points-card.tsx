"use client";

import Image from "next/image";
import { Star } from "lucide-react";
import { MyPointsHistory } from "@/components/points/points-history";
import { stickerLook } from "@/lib/stickers";
import { cn } from "@/lib/utils";
import type { PointsCardOut } from "@/lib/types";

/** Points in the group, rank "4 من 24", progress to the next sticker, the five Miss Soad stickers. */
export function PointsCard({ card }: { card: PointsCardOut }) {
  const next = card.next_sticker;
  return (
    <section
      aria-label="نقطي في الجروب"
      className="ds-rise relative flex flex-wrap items-center gap-[26px] overflow-hidden rounded-[30px] border border-accent-wash-line bg-accent-wash px-6 py-6 sm:px-7 lg:col-span-7"
      style={{ animationDelay: "80ms" }}
    >
      <svg aria-hidden className="pointer-events-none absolute inset-0 size-full" preserveAspectRatio="none">
        <g fill="var(--brand-200)">
          <circle cx="8%" cy="14%" r="4" />
          <circle cx="30%" cy="88%" r="3" />
          <circle cx="52%" cy="10%" r="5" />
          <circle cx="76%" cy="92%" r="3" />
          <circle cx="94%" cy="18%" r="4" />
        </g>
      </svg>

      <div className="relative min-w-[240px] flex-[0_1_300px]">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-accent-fg">
          <Star size={18} aria-hidden /> نقطي في الجروب
        </div>
        <div className="mt-1.5 font-num text-[64px] font-bold leading-none text-primary-soft-fg" dir="ltr">
          {card.points.toLocaleString("en-US")}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2 text-[13px]">
          <span className="rounded-full bg-primary px-3 py-1 text-primary-fg">
            الترتيب {card.rank} من {card.of}
          </span>
          <span className="rounded-full bg-surface px-3 py-1 text-text-muted">{card.group_name}</span>
        </div>
        <div className="mt-3.5 text-[13px] text-text-muted">
          {next ? `فاضلك ${next.points_needed.toLocaleString("en-US")} نقطة على ستيكر «${next.name}»` : "فتحت كل ستيكرات مس سعاد"}
        </div>
        <div
          className="mt-1.5 h-2 rounded-full bg-surface"
          role="progressbar"
          aria-label="الستيكر الجاي"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={next ? next.progress_percent : 100}
        >
          <div className="h-2 rounded-full bg-accent" style={{ width: `${next ? next.progress_percent : 100}%` }} />
        </div>
      </div>

      <div className="relative min-w-0 flex-[1_1_520px]">
        <div className="mb-2.5 text-[13px] text-text-muted">ستيكرات مس سعاد · بتتفتح كل ما نقطك تزيد</div>
        <ul className="flex flex-wrap gap-2">
          {card.stickers.map((s, i) => {
            const look = stickerLook(i);
            return (
              <li
                key={s.name}
                className={cn(
                  "ds-tap flex w-[92px] flex-col items-center gap-1.5 transition-transform duration-300 ease-[var(--ease)] hover:-translate-y-2 hover:-rotate-6 hover:scale-[1.06]",
                  !s.unlocked && "opacity-45 grayscale",
                )}
                aria-label={s.unlocked ? `ستيكر ${s.name}: اتفتح` : `ستيكر ${s.name}: محتاج ${s.threshold} نقطة`}
              >
                <div
                  className="relative size-[86px] overflow-hidden rounded-full border-4 border-surface shadow-[0_10px_22px_-12px_rgb(58_18_64/0.6)]"
                  style={{ background: look.bg }}
                >
                  <Image src="/dr-soad.png" alt="" width={104} height={135} className="-ml-[9px] mt-1 w-[104px] max-w-none" />
                </div>
                <span
                  className="relative -mt-[18px] whitespace-nowrap rounded-full bg-surface px-2.5 py-1 text-xs font-bold text-primary-soft-fg shadow-[0_6px_14px_-8px_rgb(58_18_64/0.5)]"
                  style={{ transform: `rotate(${look.rotate})` }}
                >
                  {s.name}
                </span>
                <span className="font-num text-[11px] text-text-muted">{s.unlocked ? "اتفتح" : `${s.threshold.toLocaleString("en-US")} نقطة`}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <MyPointsHistory />
    </section>
  );
}
