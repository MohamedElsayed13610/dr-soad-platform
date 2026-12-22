"use client";

import { useState } from "react";
import type { QuestionResult, ReportQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS: Record<QuestionResult, { text: string; chip: string }> = {
  correct: { text: "صح", chip: "bg-success-soft text-success-fg" },
  wrong: { text: "غلط", chip: "bg-danger-soft text-danger-fg" },
  skipped: { text: "متروك", chip: "bg-neutral-soft text-neutral-fg" },
};

const CELL: Record<QuestionResult, string> = {
  correct: "border-res-correct bg-res-correct text-white",
  wrong: "ds-hatch border-res-wrong bg-res-wrong text-white",
  skipped: "border-dashed border-text-muted/60 bg-res-skip/40 text-text",
};

/** "راجع إجاباتك": grid of numbers by result, then the chosen question with both answers and the
 *  explanation. */
export function AnswerReview({ questions }: { questions: ReportQuestion[] }) {
  const firstMiss = questions.findIndex((q) => q.result !== "correct");
  const [sel, setSel] = useState(firstMiss >= 0 ? firstMiss : 0);
  const q = questions[sel];
  if (!q) return null;

  return (
    <div className="flex flex-wrap gap-[18px]">
      <div className="min-w-0 flex-[1_1_360px] self-start rounded-[28px] border border-border bg-surface p-[22px]">
        <div className="grid grid-cols-[repeat(10,minmax(0,1fr))] gap-[7px]">
          {questions.map((item, i) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSel(i)}
              aria-label={`سؤال ${i + 1} · ${STATUS[item.result].text}`}
              aria-pressed={i === sel}
              className={cn(
                "aspect-square rounded-[10px] border-2 font-num text-xs font-bold transition-transform",
                CELL[item.result],
                i === sel && "scale-110 outline-2 outline-offset-2 outline-accent",
              )}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <div className="mt-3.5 flex gap-3.5 text-xs text-text-muted">
          {(["correct", "wrong", "skipped"] as const).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <i aria-hidden className={cn("size-2.5 rounded-[3px] border", CELL[k])} />
              {STATUS[k].text}
            </span>
          ))}
        </div>
      </div>

      <div key={q.id} className="ds-rise min-w-0 flex-[1.4_1_460px] rounded-[28px] border border-border bg-surface p-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <strong className="rounded-full bg-paper-ink px-3 py-[5px] font-num text-[15px] text-paper">سؤال {sel + 1}</strong>
          <span dir="ltr" className="rounded-full bg-primary-soft px-3 py-[5px] text-[13px] text-primary-soft-fg">{q.lesson_name}</span>
          <span className={cn("rounded-full px-3 py-[5px] text-[13px]", STATUS[q.result].chip)}>{STATUS[q.result].text}</span>
        </div>
        {q.prompt_text ? (
          <p dir="ltr" className="my-[18px] text-left font-num text-[19px] leading-[1.7]">{q.prompt_text}</p>
        ) : null}
        {q.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
          <img src={q.image_url} alt={`سؤال ${sel + 1}`} className="my-4 max-h-[48vh] w-auto max-w-full rounded-lg object-contain" />
        ) : null}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {q.choices.map((c) => {
            const isCorrect = c.id === q.correct_choice_id;
            const isMine = c.id === q.selected_choice_id;
            const tag = isCorrect && isMine ? "إجابتك · صح" : isCorrect ? "الإجابة الصح" : isMine ? "إجابتك" : "";
            return (
              <div
                key={c.id}
                dir="ltr"
                className={cn(
                  "flex items-center gap-2.5 rounded-2xl border-[1.5px] px-3.5 py-3 font-num text-base",
                  isCorrect ? "border-res-correct bg-success-soft" : isMine ? "border-res-wrong bg-danger-soft" : "border-border",
                )}
              >
                <strong
                  className={cn(
                    "flex size-[30px] flex-none items-center justify-center rounded-full text-[13px]",
                    isCorrect ? "bg-res-correct text-white" : isMine ? "bg-res-wrong text-white" : "bg-surface-2",
                  )}
                >
                  {c.label}
                </strong>
                <span className="flex-1">{c.text ?? ""}</span>
                {tag ? (
                  <span dir="rtl" className={cn("font-sans text-xs", isCorrect ? "text-success-fg" : "text-danger-fg")}>{tag}</span>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="mt-4 rounded-2xl border border-dashed border-accent/50 bg-surface-2 px-4 py-3.5 text-sm leading-[1.8] text-text-muted">
          <strong className="text-text">شرح الحل: </strong>
          {q.explanation_text ? <span dir="ltr">{q.explanation_text}</span> : <span>مفيش شرح للسؤال ده لسه.</span>}
          {q.explanation_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
            <img src={q.explanation_image_url} alt="شرح الحل" className="mt-3 max-h-[40vh] w-auto max-w-full rounded-lg object-contain" />
          ) : null}
        </div>
      </div>
    </div>
  );
}
