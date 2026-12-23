"use client";

import { AlertTriangle, BookOpenText, Clock, Expand } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { beadState, clockParts } from "@/lib/exam-runner";
import { cn } from "@/lib/utils";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

const SAVE_TEXT: Record<Exclude<SaveStatus, "idle">, string> = { saving: "بيحفظ…", saved: "اتحفظ ✓", error: "ما اتحفظش — بنحاول تاني" };

/** Design Exam header: subtitle + title, القوانين, the timer pill and "سلّم الامتحان". */
export function ExamTopBar({
  subtitle, title, remainingMs, saveStatus, violations, onSheet, onSubmit,
}: {
  subtitle: string;
  title: string;
  remainingMs: number;
  saveStatus: SaveStatus;
  violations: { count: number; limit: number };
  onSheet: (() => void) | null;
  onSubmit: () => void;
}) {
  const parts = clockParts(remainingMs);
  const urgent = remainingMs <= 5 * 60_000;
  return (
    <header className="relative flex flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-paper-line bg-[color-mix(in_srgb,var(--paper)_90%,transparent)] px-4 py-3 sm:px-10 sm:py-[18px]">
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-text-muted">
          <span>{subtitle}</span>
          {saveStatus !== "idle" ? (
            <span aria-live="polite" className={cn(saveStatus === "error" && "font-semibold text-danger-fg", saveStatus === "saved" && "text-success-fg")}>
              · {SAVE_TEXT[saveStatus]}
            </span>
          ) : null}
          {violations.count > 0 ? (
            <span className="flex items-center gap-1 text-warning-fg">
              · <AlertTriangle size={12} aria-hidden /> {violations.count}/{violations.limit} مخالفة
            </span>
          ) : null}
        </div>
        <div className="truncate text-lg font-semibold">
          <bdi>{title}</bdi>
        </div>
      </div>
      {onSheet ? (
        <button type="button" onClick={onSheet} aria-label="ورقة القوانين" className="ds-press flex h-11 items-center gap-2 rounded-[14px] border border-paper-line bg-paper-sheet px-3 text-sm sm:px-4">
          <BookOpenText size={17} aria-hidden />
          <span className="hidden sm:inline">القوانين</span>
        </button>
      ) : null}
      <button
        type="button"
        aria-label="ملء الشاشة"
        title="ملء الشاشة"
        onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
        className="ds-press hidden size-11 items-center justify-center rounded-[14px] border border-paper-line bg-paper-sheet sm:flex"
      >
        <Expand size={16} aria-hidden />
      </button>
      <div
        role="timer"
        aria-label={`الوقت الباقي ${parts.join(":")}`}
        className={cn("flex h-11 items-center gap-2.5 rounded-full px-[18px]", urgent ? "bg-accent text-on-accent" : "bg-paper-ink text-paper")}
      >
        <Clock size={16} aria-hidden />
        <strong dir="ltr" className="font-num text-lg tracking-[1px]">
          {parts.map((p, i) => (
            <span key={i}>
              {i ? <span className="ds-tick">:</span> : null}
              {p}
            </span>
          ))}
        </strong>
      </div>
      <button type="button" onClick={onSubmit} className="ds-press ms-auto flex h-11 items-center rounded-full bg-accent px-[22px] font-semibold text-on-accent sm:ms-0">
        سلّم الامتحان
      </button>
    </header>
  );
}

/** Design Exam footer: السابق, one bead per question (answered / current / flagged), التالي. */
export function BeadBar({
  count, isAnswered, isFlagged, current, onSelect, onPrev, onNext, nextLabel,
}: {
  count: number;
  isAnswered: (i: number) => boolean;
  isFlagged: (i: number) => boolean;
  current: number;
  onSelect: (i: number) => void;
  onPrev: () => void;
  onNext: () => void;
  nextLabel: ReactNode;
}) {
  // Keep the current bead in view where the strip scrolls (phones).
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  return (
    <footer className="relative flex items-center gap-3 border-t border-paper-line bg-[color-mix(in_srgb,var(--paper)_95%,transparent)] px-4 pb-[22px] pt-[18px] sm:gap-[18px] sm:px-10">
      <button type="button" onClick={onPrev} disabled={current === 0} className="ds-press h-[46px] flex-none rounded-full border border-paper-line bg-paper-sheet px-4 text-sm disabled:opacity-40 sm:px-5">
        السابق
      </button>
      <nav ref={nav} aria-label="الأسئلة" className="flex min-w-0 flex-1 gap-[7px] overflow-x-auto px-1 py-1.5 sm:flex-wrap sm:justify-center sm:overflow-visible">
        {Array.from({ length: count }, (_, i) => {
          const state = beadState(i === current, isAnswered(i));
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelect(i)}
              aria-label={`سؤال ${i + 1}${isAnswered(i) ? " · محلول" : ""}${isFlagged(i) ? " · متعلّم" : ""}`}
              aria-current={i === current ? "step" : undefined}
              className={cn(
                "relative flex size-11 flex-none items-center justify-center rounded-[11px] border-2 font-num text-[13px] font-bold transition-colors sm:size-[34px]",
                state === "current" && "border-accent bg-primary-soft text-paper-ink",
                state === "done" && "border-paper-ink bg-paper-ink text-paper",
                state === "todo" && "border-paper-line bg-paper-sheet text-paper-ink",
              )}
            >
              {i + 1}
              {isFlagged(i) ? <span aria-hidden className="absolute -left-[5px] -top-[5px] size-[11px] rounded-full border-2 border-paper bg-[#F2A93B]" /> : null}
            </button>
          );
        })}
      </nav>
      <button type="button" onClick={onNext} className="ds-press h-[46px] flex-none rounded-full bg-paper-ink px-5 text-sm text-paper sm:px-6">
        {nextLabel}
      </button>
    </footer>
  );
}
