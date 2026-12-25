import Link from "next/link";
import type { ReactNode } from "react";
import { morphCard } from "@/lib/motion";
import { pairBackground, type ObjectPair } from "@/lib/object-palette";
import { boxTabs, textDir } from "@/lib/objects";
import { cn } from "@/lib/utils";

export type GroupBoxProps = {
  name: string;
  /** Foundation rule 1.3.1: the group's stage («EST · أدفانسد») as its own label, never read from the name. */
  stage?: string | null;
  /** The schedule line, e.g. «السبت والتلاتاء · 5:00 م». */
  when: string;
  pair: ObjectPair;
  /** How many students: one folder tab rises per member (at most eight). */
  members: number;
  /** The progress line on the label: «خلصوا 1 من 4 دروس» and its percent (0–100). */
  progressText: string;
  progress: number;
  /** The counts row: «7 طلبة», «حضور 83%», «متوسط 71%». */
  counts: [string, string, string];
  href?: string;
  onClick?: () => void;
  /** Picked on the groups screen (its panel is open). */
  current?: boolean;
  index?: number;
  /** The page it opens has a hero with the same `morphName`: the card grows into it (R5.4). */
  morph?: string;
};

/** A group as a file box (design v2 Main `groups`, PHASE-R R5.3): the lid, a handle slot, a paper label with
 *  name, schedule and progress, the counts row; a folder tab per member rises out of it on hover / focus. */
export function GroupBox({ name, stage, when, pair, members, progressText, progress, counts, href, onClick, current, index = 0, morph }: GroupBoxProps) {
  const percent = Math.max(0, Math.min(100, Math.round(progress)));
  const body = (
    <>
      <span aria-hidden className="absolute inset-x-[9px] top-1 h-[60px] rounded-t-[10px] shadow-[inset_0_-22px_18px_rgb(0_0_0/0.4)]" style={{ background: pair.deep }} />
      <span aria-hidden className="absolute inset-x-[22px] -top-[22px] flex h-[70px] items-end gap-1">
        {boxTabs(members, pair).map((tab, i) => (
          <span
            key={i}
            className="ds-box-tab max-w-11 flex-1 rounded-t-lg shadow-[inset_0_2px_0_rgb(255_255_255/0.34),inset_0_-18px_14px_rgb(0_0_0/0.22)]"
            style={{ height: tab.height, background: tab.background }}
          />
        ))}
      </span>
      <span
        className="absolute inset-x-0 bottom-0 top-6 flex flex-col gap-2.5 rounded-[12px_12px_18px_18px] px-3.5 pb-3.5 pt-3 shadow-[var(--fsh),inset_0_2px_0_rgb(255_255_255/0.28)]"
        style={{ background: pairBackground(pair) }}
      >
        <span aria-hidden className="h-3.5 w-[72px] self-center rounded-[7px] bg-black/45 shadow-[inset_0_2px_3px_rgb(0_0_0/0.55),0_1px_0_rgb(255_255_255/0.22)]" />
        <span className="flex flex-col gap-[3px] rounded-[9px] border-2 border-obj-paper-line bg-obj-paper px-3 pb-2.5 pt-[7px] text-obj-paper-ink shadow-[0_2px_0_rgb(0_0_0/0.2)]">
          <span className="flex min-w-0 items-center justify-between gap-2">
            <strong dir={textDir(name)} className="min-w-0 truncate text-right font-display text-[26px] font-normal leading-tight">{name}</strong>
            {stage ? <span dir="ltr" className="flex-none rounded-full border border-obj-paper-line px-2 py-0.5 text-xs font-semibold">{stage}</span> : null}
          </span>
          <span className="truncate text-[13px] text-obj-paper-muted">{when || "لسه من غير ميعاد"}</span>
          <span className="flex justify-between gap-2 text-xs text-obj-paper-muted">
            <span>{progressText}</span>
            <strong dir="ltr" className="font-num font-bold">{percent}%</strong>
          </span>
          <span aria-hidden className="block h-1.5 overflow-hidden rounded-[3px] bg-obj-paper-track">
            <span className="block h-full rounded-[3px] bg-obj-paper-bar" style={{ width: `${percent}%` }} />
          </span>
        </span>
        <span className="mt-auto flex justify-between gap-2 text-[13px] font-medium text-white">
          {counts.map((c) => <span key={c}>{c}</span>)}
        </span>
      </span>
    </>
  );
  const shell = cn(
    "ds-box relative block h-[226px] w-full rounded-[18px] text-right text-white",
    current && "outline outline-[3px] outline-offset-4 outline-ring",
  );
  return (
    <div className="ds-card-rise box-border pt-9" style={{ animationDelay: `${Math.min(index, 8) * 0.05}s` }}>
      {onClick ? (
        <button type="button" onClick={onClick} aria-pressed={current} className={shell}>
          {body}
        </button>
      ) : (
        <Link href={href ?? "#"} onClick={morph ? morphCard(morph) : undefined} aria-current={current ? "true" : undefined} className={shell}>
          {body}
        </Link>
      )}
    </div>
  );
}

/** One shelf of boxes, «البيزكس» or «الأدفانسد» (design v2 Main lanes): a numbered title and a plank under
 *  every row. `empty` shows when it holds no boxes. */
export function Shelf({ n, title, sub, tone, empty, children, index = 0 }: { n: number; title: string; sub: string; tone: "basics" | "advanced"; empty?: string; children?: ReactNode; index?: number }) {
  const advanced = tone === "advanced";
  const has = Array.isArray(children) ? children.length > 0 : !!children;
  return (
    <section
      aria-label={title}
      className="ds-card-rise flex min-w-0 flex-col gap-1 overflow-hidden rounded-[28px] border border-border px-6 pt-5 text-text shadow-[var(--sh)]"
      style={{ background: advanced ? "var(--lane2)" : "var(--lane1)", animationDelay: `${index * 0.08}s` }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn("grid size-9 place-items-center rounded-[11px] font-num text-[17px] font-bold", advanced ? "bg-accent text-on-accent" : "bg-text text-bg")}>{n}</span>
        <h2 className="m-0 font-display text-[28px] font-normal leading-tight">{title}</h2>
        <span className="ms-auto text-sm text-text-muted">{sub}</span>
      </div>
      {has ? (
        <div className="ds-shelf-rows -mx-6 grid auto-rows-[300px] grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-x-6 px-[30px]">{children}</div>
      ) : (
        <p className="m-0 pb-10 pt-[26px] text-center text-[15px]">{empty ?? "مفيش جروبات في المرحلة دي لسه"}</p>
      )}
    </section>
  );
}
