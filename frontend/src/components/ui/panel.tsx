import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A v2 card with a Lalezar title (design v2: «أهم الملاحظات», «بياناتي», «محتاجين منك دلوقتي»…).
 *  `aside` sits at the other end of the title line: a short note or a link. */
export function Panel({ title, aside, className, children, id }: { title: string; aside?: ReactNode; className?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} aria-label={title} className={cn("min-w-0 rounded-[24px] border border-border bg-surface p-[18px] shadow-[var(--shadow-1)] sm:p-[22px]", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-normal">{title}</h2>
        {typeof aside === "string" ? <span className="text-[13px] text-text-muted">{aside}</span> : aside}
      </div>
      {children}
    </section>
  );
}
