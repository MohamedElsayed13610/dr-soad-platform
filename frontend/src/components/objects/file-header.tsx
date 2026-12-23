import type { ReactNode } from "react";
import { morphHero } from "@/lib/motion";
import { pairBackground, type ObjectPair } from "@/lib/object-palette";
import { cn } from "@/lib/utils";

/** The file tab + two-tone hero of a student's or a group's page (design v2 Main `student` / `group`,
 *  PHASE-R R5.3): «ملف الطالب · DS-000005», «ملف الجروب · EST · أدفانسد». The tab sits on the start
 *  side, so the hero's start-top corner is square. `title` is the page's h1. */
export function FileHeader({ label, tag, pair, title, children, aside, className, morph }: {
  /** «ملف الطالب», «ملف الجروب». */
  label: string;
  /** After the dot: a code or «EST · أدفانسد» (kept left-to-right). */
  tag?: string;
  pair: ObjectPair;
  title: string;
  /** Under the title: the group line, phone, chips… */
  children?: ReactNode;
  /** The hero's other side: the points, a ring, the buttons. */
  aside?: ReactNode;
  className?: string;
  /** The card's `morphName`: the folder or box that opened this page grows into the hero (R5.4). */
  morph?: string;
}) {
  return (
    <div className={cn("flex flex-col items-start", className)}>
      <div className="-mb-[18px] rounded-t-2xl px-6 pb-[27px] pt-[9px] text-sm font-semibold text-white" style={{ background: pair.deep }}>
        {label}
        {tag ? <> · <span dir="ltr">{tag}</span></> : null}
      </div>
      <section ref={morph ? morphHero(morph) : undefined} aria-label={title} className="relative flex w-full flex-wrap items-stretch gap-[26px] rounded-[30px] rounded-ss-none p-5 text-white sm:p-7" style={{ background: pairBackground(pair) }}>
        <div className="flex min-w-0 flex-[1_1_400px] flex-col justify-between gap-[18px]">
          <div>
            <h1 className="m-0 mb-3 font-display text-[clamp(38px,6vw,58px)] font-normal leading-[1.2]">{title}</h1>
            {children}
          </div>
        </div>
        {aside ? <div className="flex min-w-0 flex-[0_1_auto] flex-col gap-3">{aside}</div> : null}
      </section>
    </div>
  );
}
