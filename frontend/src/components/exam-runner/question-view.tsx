"use client";

import { Flag } from "lucide-react";
import { answeredLabel, questionLabel } from "@/lib/exam-runner";
import type { AttemptQuestionOut } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Design Exam main column: question pill, progress, "راجعه بعدين", the question on paper and four
 *  choices, each with its own strike-out button. */
export function QuestionView({
  question, index, total, answered, selected, flagged, onFlag, onPick, isStruck, onStrike,
}: {
  question: AttemptQuestionOut;
  index: number;
  total: number;
  answered: number;
  selected: number | null;
  flagged: boolean;
  onFlag: () => void;
  onPick: (choiceId: number) => void;
  isStruck: (choiceId: number) => boolean;
  onStrike: (choiceId: number) => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-[18px]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-paper-ink px-3.5 py-1.5 font-num text-[15px] font-bold text-paper">{questionLabel(index, total)}</span>
        <span className="text-sm text-text-muted">{answeredLabel(answered, total)}</span>
        <button
          type="button"
          onClick={onFlag}
          aria-pressed={flagged}
          className={cn(
            "ds-press ms-auto flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-[13px]",
            flagged ? "border-[#F2A93B] bg-warning-soft text-warning-fg" : "border-paper-line bg-paper-sheet",
          )}
        >
          <Flag size={15} aria-hidden className={flagged ? "fill-current" : undefined} />
          {flagged ? "متعلّم للمراجعة" : "راجعه بعدين"}
        </button>
      </div>

      <section key={question.id} className="ds-rise rounded-[28px] border border-paper-line bg-paper-sheet px-5 py-6 shadow-[0_30px_60px_-40px_rgb(58_18_64/0.35)] sm:px-[34px] sm:py-[30px]">
        {question.prompt_text ? (
          <p dir="ltr" className="text-left font-num text-lg font-medium leading-[1.7] sm:text-[22px]">
            {question.prompt_text}
          </p>
        ) : null}
        {question.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, preloaded by the runner
          <img src={question.image_url} alt={`سؤال ${index + 1}`} className={cn("mx-auto max-h-[52vh] w-auto max-w-full object-contain", question.prompt_text && "mt-4")} />
        ) : null}
      </section>

      <div role="radiogroup" aria-label="الاختيارات" className="flex flex-col gap-2.5 pb-6">
        {question.choices.map((c) => {
          const on = selected === c.id;
          const struck = isStruck(c.id);
          return (
            <div
              key={c.id}
              className={cn(
                "flex items-center gap-3 rounded-[20px] border-[1.5px] px-3.5 py-3 transition-colors sm:gap-4 sm:px-[18px] sm:py-3.5",
                on ? "border-accent bg-primary-soft" : "border-paper-line bg-paper-sheet hover:border-accent/50",
              )}
            >
              <button type="button" role="radio" aria-checked={on} onClick={() => onPick(c.id)} className="flex min-w-0 flex-1 items-center gap-4 text-start">
                <span className={cn("flex size-10 flex-none items-center justify-center rounded-full font-num font-bold", on ? "bg-accent text-on-accent" : "bg-paper text-paper-ink")}>
                  {c.label}
                </span>
                {c.text ? (
                  <span dir="ltr" className={cn("min-w-0 flex-1 text-left font-num text-lg font-medium sm:text-xl", struck ? "text-paper-muted line-through" : "text-paper-ink")}>
                    {c.text}
                  </span>
                ) : (
                  <span className={cn("flex-1 text-sm", struck ? "text-paper-muted line-through" : "text-text-muted")}>اختيار {c.label}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onStrike(c.id)}
                aria-label={`شطب الاختيار ${c.label}`}
                aria-pressed={struck}
                className={cn("size-11 flex-none rounded-[10px] border bg-paper font-num text-sm text-text-muted line-through sm:size-9", struck ? "border-paper-ink" : "border-paper-line")}
              >
                {c.label}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
