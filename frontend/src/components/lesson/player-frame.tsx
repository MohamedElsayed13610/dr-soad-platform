"use client";

import type { ComponentProps, ReactNode } from "react";
import { Check } from "lucide-react";
import Link from "next/link";
import { MovingWatermark } from "@/components/lesson/moving-watermark";
import { coverGradient } from "@/lib/lessons";
import { cn } from "@/lib/utils";

/**
 * The lesson video's box (design v2 Lessons, `vsec`): the lesson's cover colours, its big faint
 * number, the moving watermark on top of everything (SECURITY.md B4), and the player inside.
 */
export function PlayerFrame({ number, watermark, children, className, style, ...rest }: ComponentProps<"section"> & { number: number; watermark: string }) {
  return (
    <section
      {...rest}
      aria-label="فيديو الدرس"
      className={cn("relative isolate aspect-video min-h-[230px] w-full overflow-hidden rounded-[22px] text-white shadow-[0_14px_22px_rgb(0_0_0/0.35)] sm:min-h-[300px] sm:rounded-[30px]", className)}
      style={{ background: coverGradient(number), ...style }}
    >
      <span aria-hidden dir="ltr" className="pointer-events-none absolute left-[5%] top-[-4%] font-num text-[min(46vw,520px)] font-bold leading-none text-white/[.13]">
        {number}
      </span>
      {children}
      <MovingWatermark text={watermark} />
    </section>
  );
}

/** A message in the middle of the player box (no video, deleted recording, error). */
export function PlayerMessage({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 p-6 text-center text-[17px] font-semibold">{children}</div>;
}

/**
 * The first full watch (design `start="won"`): the "+N" star, the cheer and the way on. Points
 * arrive with R3; until then the star shows a tick.
 */
export function WonBurst({ title, gain, total, sticker, nextHref }: { title: string; gain: number | null; total: number | null; sticker: string | null; nextHref: string | null }) {
  return (
    <div role="status" className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-[rgb(16_6_22/0.86)] p-5 text-center">
      <div className="ds-burst relative size-[150px] sm:size-[210px]">
        <svg aria-hidden viewBox="0 0 100 100" className="size-full">
          <path d="M50 3l11 13 16-6 4 17 17 4-6 16 6 16-17 4-4 17-16-6-11 13-11-13-16 6-4-17-17-4 6-16-6-16 17-4 4-17 16 6z" fill="#D7F171" />
        </svg>
        <strong dir="ltr" className="absolute inset-0 grid place-items-center font-num text-[40px] font-bold text-[#210A28] sm:text-[56px]">
          {gain ? `+${gain}` : <Check size={64} strokeWidth={3} aria-hidden />}
        </strong>
      </div>
      <h2 className="text-[28px] font-bold leading-tight sm:text-[42px]">
        {sticker ? <>فتحت ستيكر «{sticker}»</> : <>عاش! خلصت <bdi dir="ltr">{title}</bdi></>}
      </h2>
      {total !== null ? <p className="text-[17px]">معاك دلوقتي <span className="font-num">{total.toLocaleString("en-US")}</span> نقطة</p> : null}
      <div className="mt-2 flex flex-wrap justify-center gap-2.5">
        {nextHref ? (
          <Link href={nextHref} className="flex min-h-[54px] items-center rounded-2xl bg-[#D7F171] px-6 text-[17px] font-bold text-[#210A28]">الدرس اللي بعده</Link>
        ) : null}
        <Link href="/lessons" className="flex min-h-[54px] items-center rounded-2xl border-2 border-white/70 px-6 text-[17px] font-semibold">كل الدروس</Link>
      </div>
    </div>
  );
}
