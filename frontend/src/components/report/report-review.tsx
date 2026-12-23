"use client";

import { useState } from "react";
import { questionRow } from "@/lib/report";
import type { ReportQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";

/** «راجع إجاباتك» (design v2 Exams `report`): every question on one list with its level, both
 *  answers and the result; each one that wasn't right shows its explanation. The question itself
 *  opens under «شوف السؤال», so nothing sends her to another page. */
export function AnswerReview({ questions }: { questions: ReportQuestion[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {questions.map((q, i) => {
        const row = questionRow(q);
        return (
          <li key={q.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-surface-2 px-3.5 py-3">
            <span dir="ltr" className="grid size-10 flex-none place-items-center rounded-xl font-num text-base font-bold text-[#210A28]" style={{ background: row.fill }}>
              <span className="sr-only">سؤال </span>
              {i + 1}
            </span>
            <span className="min-w-0 flex-[1_1_160px]">
              <strong dir="ltr" className="block text-right text-[15px] font-semibold">{q.lesson_name}</strong>
              <span className="text-[13px] text-text-muted">{row.sub}</span>
            </span>
            {row.answer ? <span className="text-sm">{row.answer}</span> : null}
            <span className="rounded-[9px] px-3 py-[3px] text-[13px] font-bold text-[#210A28]" style={{ background: row.fill }}>{row.word}</span>
            {row.explain && (q.explanation_text || q.explanation_image_url) ? <Explanation q={q} /> : null}
            <QuestionDetails q={q} n={i + 1} />
          </li>
        );
      })}
    </ol>
  );
}

function Explanation({ q, className }: { q: ReportQuestion; className?: string }) {
  return (
    <div className={cn("basis-full rounded-xl bg-surface px-3 py-2.5 text-sm leading-[1.7]", className)}>
      <strong>شرح الحل: </strong>
      {q.explanation_text ? <bdi className="whitespace-pre-line">{q.explanation_text}</bdi> : null}
      {q.explanation_image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
        <img src={q.explanation_image_url} alt="شرح الحل" loading="lazy" className="mt-2.5 max-h-[40vh] w-auto max-w-full rounded-lg object-contain" />
      ) : null}
    </div>
  );
}

/** The question opens on demand: its images load only then (a mock has 58). */
function QuestionDetails({ q, n }: { q: ReportQuestion; n: number }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="basis-full" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="w-fit cursor-pointer rounded-md text-sm font-semibold text-text-muted underline underline-offset-4">شوف السؤال</summary>
      {open ? <Question q={q} n={n} /> : null}
    </details>
  );
}

function Question({ q, n }: { q: ReportQuestion; n: number }) {
  return (
    <div className="mt-2.5 rounded-xl bg-surface p-3.5">
      {q.prompt_text ? <p dir="ltr" className="mb-3 whitespace-pre-line text-left font-num text-[17px] leading-[1.7]">{q.prompt_text}</p> : null}
      {q.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
        <img src={q.image_url} alt={`سؤال ${n}`} loading="lazy" className="mb-3 max-h-[48vh] w-auto max-w-full rounded-lg object-contain" />
      ) : null}
      <ul className="grid gap-2 sm:grid-cols-2">
        {q.choices.map((c) => {
          const isCorrect = c.id === q.correct_choice_id;
          const isMine = c.id === q.selected_choice_id;
          const tag = isCorrect && isMine ? "إجابتك · صح" : isCorrect ? "الإجابة الصح" : isMine ? "إجابتك" : "";
          return (
            <li
              key={c.id}
              dir="ltr"
              className={cn(
                "flex items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-2.5 font-num",
                isCorrect ? "border-res-correct bg-success-soft" : isMine ? "border-res-wrong bg-danger-soft" : "border-border",
              )}
            >
              <strong
                className={cn(
                  "grid size-7 flex-none place-items-center rounded-full text-[13px]",
                  isCorrect ? "bg-res-correct text-white" : isMine ? "bg-res-wrong text-white" : "bg-surface-2",
                )}
              >
                {c.label}
              </strong>
              <span className="flex-1">{c.text ?? ""}</span>
              {tag ? <span dir="rtl" className={cn("font-sans text-xs", isCorrect ? "text-success-fg" : "text-danger-fg")}>{tag}</span> : null}
            </li>
          );
        })}
      </ul>
      {q.result === "correct" && (q.explanation_text || q.explanation_image_url) ? <Explanation q={q} className="mt-3 bg-surface-2" /> : null}
    </div>
  );
}
