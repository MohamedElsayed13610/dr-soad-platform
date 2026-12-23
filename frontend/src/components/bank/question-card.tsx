"use client";

import { Pencil, Trash2 } from "lucide-react";
import type { BankQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";

export const DIFFICULTY: Record<BankQuestion["difficulty"], { label: string; chip: string }> = {
  easy: { label: "سهل", chip: "bg-success-soft text-success-fg" },
  medium: { label: "متوسط", chip: "bg-warning-soft text-warning-fg" },
  hard: { label: "صعب", chip: "bg-danger-soft text-danger-fg" },
};

/** Source chip: "بيزكس", or the real exam's name (its own direction) and the question number. */
export function SourceText({ q }: { q: Pick<BankQuestion, "source_kind" | "source_label" | "source_number"> }) {
  if (q.source_kind !== "real_exam") return <>بيزكس</>;
  return (
    <>
      <bdi>{q.source_label || "امتحان حقيقي"}</bdi>
      {q.source_number ? <> · س {q.source_number}</> : null}
    </>
  );
}

/** One bank question (design Admin-Bank card): the question on "paper", chips, answer, usage. */
export function QuestionCard({ q, onEdit, onDelete, delay = 0 }: { q: BankQuestion; onEdit: () => void; onDelete: () => void; delay?: number }) {
  const real = q.source_kind === "real_exam";
  return (
    <article className="ds-rise group relative rounded-[22px] border border-border bg-surface p-4" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex h-[110px] items-center justify-center overflow-hidden rounded-[14px] border border-paper-line bg-paper p-3">
        {q.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from storage
          <img src={q.image_url} alt={q.prompt_text || "صورة السؤال"} className="max-h-full max-w-full object-contain" loading="lazy" />
        ) : (
          <span dir="ltr" className="line-clamp-4 text-center font-num text-sm leading-[1.5] text-paper-ink">
            {q.prompt_text}
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
        <span className={cn("rounded-full px-2.5 py-1", DIFFICULTY[q.difficulty].chip)}>{DIFFICULTY[q.difficulty].label}</span>
        <span className="rounded-full bg-neutral-soft px-2.5 py-1 text-text-muted">{q.question_type === "numeric" ? "رقمي" : "اختيار"}</span>
        <span className={cn("rounded-full px-2.5 py-1", real ? "bg-violet-soft text-violet-fg" : "bg-primary-soft text-primary-soft-fg")}>
          <SourceText q={q} />
        </span>
      </div>
      <div className="mt-2.5 flex items-center justify-between text-xs text-text-muted">
        <span>
          الإجابة: <strong className="font-num text-sm text-success-fg">{q.correct_label ?? "—"}</strong>
        </span>
        <span>اتستخدم في {q.used_in_exams} امتحان</span>
      </div>
      <div className="absolute left-6 top-6 flex gap-1.5 transition-opacity duration-200 focus-within:opacity-100 group-hover:opacity-100 lg:opacity-0">
        <button type="button" onClick={onEdit} aria-label="عدّلي السؤال" title="عدّلي السؤال" className="ds-press flex size-11 items-center justify-center rounded-[12px] bg-primary text-primary-fg">
          <Pencil size={15} aria-hidden />
        </button>
        <button type="button" onClick={onDelete} aria-label="امسحي السؤال" title="امسحي السؤال" className="ds-press flex size-11 items-center justify-center rounded-[12px] bg-danger-soft text-danger-fg">
          <Trash2 size={15} aria-hidden />
        </button>
      </div>
    </article>
  );
}
