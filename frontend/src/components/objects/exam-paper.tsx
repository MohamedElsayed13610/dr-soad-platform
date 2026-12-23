import Link from "next/link";
import { morphCard } from "@/lib/motion";
import { examKindColor, paperActionClass, percentLabel, scoreFill, textDir, type ExamKind, type PaperAction } from "@/lib/objects";
import { cn } from "@/lib/utils";

export type ExamPaperProps = {
  kind: ExamKind;
  title: string;
  /** «10 أسئلة · 15 دقيقة». */
  meta: string;
  /** The state word on the top line («متاح», «لسه ما بدأش»…); empty on a late paper. */
  state?: string;
  /** The deadline or the day it was handed in. */
  when: string;
  cta: string;
  action: PaperAction;
  /** Where the paper leads; none when there's nothing to open yet (the paper is then just read). */
  href?: string | null;
  /** A link out (the WhatsApp ask on a late paper): opens in a new tab. */
  external?: boolean;
  /** The red «فات ميعاده» stamp. */
  late?: boolean;
  /** Handed in: the round score badge (percent). */
  score?: number | null;
  index?: number;
  /** The page it opens has a hero with the same `morphName`: the card grows into it (R5.4). */
  morph?: string;
};

/** An exam as a clipped paper (design v2 Exams.dc.html, PHASE-R R5.3): a clip, a coloured top edge by kind
 *  (Quiz / Mock), meta, deadline and the button; a red stamp when late, a round score badge when handed in.
 *  It lifts and tilts on hover / focus. */
export function ExamPaper({ kind, title, meta, state, when, cta, action, href, external, late, score, index = 0, morph }: ExamPaperProps) {
  const color = examKindColor(kind);
  const kindLabel = kind === "mock" ? "Mock" : "Quiz";
  const done = score !== undefined && score !== null;
  const label = `${cta}: ${kindLabel} ${title}`;
  const shell = "relative block w-full rounded-[14px] pt-4 text-right";
  // Something to open: lifts on hover like the others. Nothing yet: a plain sheet that doesn't move.
  const body = (
    <>
      <span aria-hidden className="absolute -top-2 left-1/2 -ml-[17px] h-6 w-[34px] rounded-t-xl border-4 border-b-0 border-obj-paper-line" />
      <span aria-hidden className="absolute left-1/2 top-1.5 z-[1] -ml-[41px] h-7 w-[82px] rounded-[8px_8px_5px_5px] bg-[linear-gradient(180deg,#6a5878_0%,#3a2b45_100%)] shadow-[0_3px_5px_rgb(0_0_0/0.35),inset_0_1px_0_rgb(255_255_255/0.3)]" />
      <span
        className="relative flex min-h-[268px] flex-col gap-2 rounded-[14px] border-t-[12px] bg-obj-paper px-[18px] pb-[18px] pt-[30px] text-obj-paper-ink shadow-[var(--fsh),-7px_8px_0_-2px_var(--obj-paper-2)]"
        style={{ borderTopColor: color }}
      >
        <span className="flex items-center justify-between gap-2 text-[13px]">
          <span dir="ltr" className="rounded-[9px] px-3 py-[3px] font-bold text-white" style={{ background: color }}>{kindLabel}</span>
          {state && !late ? <span className="text-obj-paper-muted">{state}</span> : null}
        </span>
        <strong dir={textDir(title)} className={cn("text-right font-display text-[28px] font-normal leading-tight", done && "pl-[84px]")}>{title}</strong>
        <span className="text-sm text-obj-paper-muted">{meta}</span>
        <span className="border-t border-dashed border-obj-paper-line pt-2 text-sm font-semibold">{when}</span>
        <span className={cn("mt-auto flex min-h-12 items-center justify-center rounded-[14px] border-2 text-base font-bold", paperActionClass(action))}>{cta}</span>
        {late ? (
          <span className="ds-stamp absolute left-3 top-3.5 -rotate-6 rounded-[10px] border-[3px] border-[#B3261E] bg-obj-paper px-3 py-px font-display text-[19px] leading-normal text-[#B3261E]">
            فات ميعاده
          </span>
        ) : null}
        {done ? (
          <span dir="ltr" className="absolute left-3.5 top-16 grid size-[74px] -rotate-6 place-items-center rounded-full font-num text-[22px] font-bold text-obj-paper-ink shadow-[0_3px_0_rgb(0_0_0/0.18)]" style={{ background: scoreFill(score) }}>
            {percentLabel(score)}
          </span>
        ) : null}
      </span>
    </>
  );
  return (
    <article className="ds-card-rise" style={{ animationDelay: `${Math.min(index, 12) * 0.06}s` }}>
      {href && external ? (
        <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={cn("ds-ex", shell)}>
          {body}
        </a>
      ) : href ? (
        <Link href={href} onClick={morph ? morphCard(morph) : undefined} aria-label={label} className={cn("ds-ex", shell)}>
          {body}
        </Link>
      ) : (
        <div role="group" aria-label={label} className={shell}>
          {body}
        </div>
      )}
    </article>
  );
}
