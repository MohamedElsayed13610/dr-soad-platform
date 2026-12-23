"use client";

import { medalFor, trendText } from "@/lib/stickers";
import { cn } from "@/lib/utils";
import { visibleRows } from "@/lib/student-home";
import type { PointsCardOut } from "@/lib/types";

function trendClass(trend: number | null): string {
  if (trend === null) return "text-accent-fg";
  if (trend > 0) return "text-success-fg";
  if (trend < 0) return "text-danger-fg";
  return "text-text-subtle";
}

/** "ترتيب الجروب": classmates by points, weekly trend, top three medals, own row highlighted. */
export function GroupBoard({ card }: { card: PointsCardOut }) {
  return (
    <section
      aria-label="ترتيب الجروب"
      className="ds-rise rounded-[30px] border border-border bg-surface px-[18px] py-5 lg:col-span-5"
      style={{ animationDelay: "80ms" }}
    >
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[17px] font-semibold">ترتيب الجروب</h2>
        <span className="text-xs text-text-muted">{card.group_name}</span>
      </div>
      <ol className="mt-3 flex flex-col gap-1">
        {visibleRows(card.board).map((row, i) =>
          row === "gap" ? (
            <li key="gap" aria-hidden className="text-center text-xs leading-none text-text-subtle">⋯</li>
          ) : (
            <li
              key={`${row.rank}-${row.full_name}-${i}`}
              aria-current={row.is_me ? "true" : undefined}
              className={cn(
                "ds-tap grid grid-cols-[34px_36px_minmax(0,1fr)_auto_70px] items-center gap-2.5 rounded-[14px] border-[1.5px] px-2 py-[7px] transition-[transform,translate,scale,rotate,background] duration-200 hover:-translate-x-1",
                row.is_me ? "border-accent bg-primary-soft" : "border-transparent",
              )}
            >
              <span
                className={cn(
                  "flex size-[30px] items-center justify-center rounded-[10px] font-num text-[13px] font-bold",
                  row.rank > 3 && "bg-neutral-soft text-text-muted",
                )}
                style={medalFor(row.rank) ? { background: medalFor(row.rank)?.bg, color: medalFor(row.rank)?.fg } : undefined}
              >
                {row.rank}
              </span>
              <span
                aria-hidden
                className={cn(
                  "flex size-[34px] items-center justify-center rounded-full text-[13px] font-semibold",
                  row.is_me ? "bg-accent text-on-accent" : i % 2 ? "bg-[var(--brand-200)] text-primary" : "bg-primary text-primary-fg",
                )}
              >
                {row.full_name.charAt(0)}
              </span>
              <span className={cn("truncate text-sm", row.is_me ? "font-bold" : "font-normal")}>
                {row.full_name}
                {row.is_me ? " (إنت)" : ""}
              </span>
              <span className={cn("text-[11px]", trendClass(row.trend))} title="مقارنة ببداية الأسبوع">
                {trendText(row.trend)}
              </span>
              <strong className="text-left font-num text-[15px] text-primary-soft-fg">{row.points.toLocaleString("en-US")}</strong>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}
