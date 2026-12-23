"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useMyPointsHistory, useStudentPointsHistory } from "@/hooks/use-points";
import { historyLine } from "@/lib/points";
import type { PointEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ListProps {
  events: PointEvent[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  empty: string;
}

/** «نقطي جت منين»: the latest 20 point events, newest first (R3). */
export function PointsHistoryList({ events, isLoading, isError, onRetry, empty }: ListProps) {
  if (isError) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
        مش قادرين نجيب النقط دلوقتي.
        <button type="button" onClick={onRetry} className="font-semibold text-primary-soft-fg underline underline-offset-4">
          جرّب تاني
        </button>
      </p>
    );
  }
  if (isLoading || !events) {
    return (
      <div className="flex flex-col gap-2" aria-busy>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-12 rounded-2xl" />
        ))}
      </div>
    );
  }
  if (events.length === 0) return <p className="text-sm text-text-muted">{empty}</p>;
  return (
    <ol className="flex flex-col gap-1.5">
      {events.map((event) => {
        const line = historyLine(event);
        return (
          <li key={event.id} className="flex items-center gap-3 rounded-2xl bg-surface px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">
                {line.what}
                {line.from ? (
                  <>
                    {" · "}
                    <bdi dir="auto" className="font-normal text-text-muted">
                      {line.from}
                    </bdi>
                  </>
                ) : null}
              </div>
              <div className="text-xs text-text-muted">{line.when}</div>
            </div>
            <span
              dir="ltr"
              className={cn(
                "flex-none rounded-full px-2.5 py-1 font-num text-sm font-bold",
                line.up ? "bg-success-soft text-success-fg" : "bg-danger-soft text-danger-fg",
              )}
            >
              {line.points}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Disclosure({ label, open, onToggle, panelId }: { label: string; open: boolean; onToggle: () => void; panelId: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={panelId}
      onClick={onToggle}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-semibold text-primary-soft-fg underline-offset-4 hover:underline"
    >
      {label}
      <ChevronDown size={16} aria-hidden className={cn("transition-transform duration-200", open && "rotate-180")} />
    </button>
  );
}

/** On the student's points card: closed until she asks, so the home page stays one request. */
export function MyPointsHistory() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const query = useMyPointsHistory(open);
  return (
    <div className="relative basis-full">
      <Disclosure label="نقطي جت منين؟" open={open} onToggle={() => setOpen((v) => !v)} panelId={panelId} />
      {open ? (
        <div id={panelId} className="mt-2.5">
          <PointsHistoryList
            events={query.data}
            isLoading={query.isLoading}
            isError={query.isError}
            onRetry={() => query.refetch()}
            empty="لسه مفيش نقط. احضر الحصة أو شوف درس للآخر وهتبان هنا."
          />
        </div>
      ) : null}
    </div>
  );
}

/** On the student file (admin): the same list, opened on demand. */
export function StudentPointsHistory({ studentId, className }: { studentId: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const query = useStudentPointsHistory(studentId, open);
  return (
    <section aria-label="النقط جت منين" className={cn("ds-rise rounded-[26px] border border-border bg-surface p-[22px]", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">النقط</h2>
        <Disclosure label="النقط جت منين؟" open={open} onToggle={() => setOpen((v) => !v)} panelId={panelId} />
      </div>
      <p className="mt-0.5 text-xs text-text-muted">بتيجي من الحضور، وأول مرة يشوف الدرس للآخر، وأول محاولة في الكويز والموك، وتعديلاتك.</p>
      {open ? (
        <div id={panelId} className="mt-3 rounded-[20px] bg-surface-2 p-2">
          <PointsHistoryList
            events={query.data}
            isLoading={query.isLoading}
            isError={query.isError}
            onRetry={() => query.refetch()}
            empty="لسه مفيش نقط اتسجلت للطالب ده."
          />
        </div>
      ) : null}
    </section>
  );
}
