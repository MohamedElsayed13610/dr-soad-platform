"use client";

import { cn } from "@/lib/utils";
import type { GroupCard } from "@/lib/types";

export function percentText(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : `${Math.round(value)}%`;
}

export function progressLabel(card: GroupCard): string {
  if (!card.course_id) return "لسه من غير مرحلة";
  return card.stage === "advanced"
    ? `حلّوا ${card.progress_done} من ${card.progress_total} موك`
    : `خلصوا ${card.progress_done} من ${card.progress_total} درس`;
}

/** A group card in the Basics (light) or Advanced (dark) lane — design/Admin-Groups.dc.html. */
export function GroupLaneCard({
  card,
  tone,
  selected,
  onSelect,
  delay = 0,
}: {
  card: GroupCard;
  tone: "light" | "dark";
  selected: boolean;
  onSelect: () => void;
  delay?: number;
}) {
  const dark = tone === "dark";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        "ds-rise ds-lift w-full cursor-pointer rounded-[22px] border-2 p-4 text-start",
        dark ? "bg-on-dark-tint text-on-dark" : "bg-surface text-text",
        selected ? "border-accent" : "border-transparent",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-base font-semibold">{card.name}</div>
          <div className={cn("mt-0.5 text-xs", dark ? "text-on-dark-muted" : "text-text-muted")}>{card.schedule_text || "المواعيد لسه متحددتش"}</div>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-[11px]",
            dark ? "bg-on-dark-line text-on-dark-accent" : "bg-primary-soft text-accent-fg",
          )}
        >
          لايف
        </span>
      </div>

      <div className={cn("mt-3 flex justify-between text-xs", dark ? "text-on-dark-muted" : "text-text-muted")}>
        <span>{progressLabel(card)}</span>
        <span className="font-num font-bold" dir="ltr">{card.progress_percent}%</span>
      </div>
      <div className={cn("mt-1.5 h-1.5 rounded-full", dark ? "bg-on-dark-line" : "bg-neutral-soft")}>
        <div
          className={cn("h-1.5 rounded-full", dark ? "bg-on-dark-accent" : "bg-accent")}
          style={{ width: `${Math.min(100, Math.max(0, card.progress_percent))}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className={cn("rounded-full px-2.5 py-1", dark ? "bg-on-dark-tint" : "bg-neutral-soft")}>{card.members_count} طالب</span>
        <span className={cn("rounded-full px-2.5 py-1", dark ? "bg-success-on-dark-soft text-success-on-dark" : "bg-success-soft text-success-fg")}>
          حضور <span dir="ltr">{percentText(card.attendance_percent)}</span>
        </span>
        <span className={cn("rounded-full px-2.5 py-1", dark ? "bg-violet-on-dark-soft text-violet-on-dark" : "bg-violet-soft text-violet-fg")}>
          متوسط <span dir="ltr">{percentText(card.average_percent)}</span>
        </span>
      </div>
    </button>
  );
}
