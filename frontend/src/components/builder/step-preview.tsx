"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DIFFICULTY } from "@/components/bank/question-card";
import { useReplaceQuestion } from "@/hooks/use-exams";
import { lessonColor } from "@/lib/builder";
import type { AdminExamDetail, ExamQuestionOut } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Step 2: the drawn questions, by lesson, each with "بدّل" (another question of the same lesson). */
export function StepPreview({ exam, onBack, onNext }: { exam: AdminExamDetail; onBack: () => void; onNext: () => void }) {
  const replace = useReplaceQuestion(exam.id);
  const [busy, setBusy] = useState<number | null>(null);
  const order = exam.blueprint?.lessons.map((l) => l.lesson_id) ?? [];
  const groups: { lessonId: number | null; title: string; items: ExamQuestionOut[] }[] = [];
  for (const q of exam.questions) {
    const last = groups[groups.length - 1];
    if (last && last.lessonId === q.lesson_id) last.items.push(q);
    else groups.push({ lessonId: q.lesson_id, title: q.topic, items: [q] });
  }

  async function swap(q: ExamQuestionOut) {
    setBusy(q.id);
    try {
      await replace.mutateAsync(q.id);
      toast.success(`اتبدّل سؤال ${q.position}`);
    } catch {
      // the error toast is shown globally (e.g. no other question in this lesson)
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-[22px]">
      <div className="flex flex-wrap items-center gap-3 rounded-[22px] border border-border bg-surface px-[18px] py-3.5">
        <p className="min-w-0 flex-1 text-sm text-text-muted">
          <b className="font-num text-text">{exam.question_count}</b> سؤال اتسحبوا من البنك. مش عاجبك سؤال؟ دوس «بدّل» ويتجاب غيره من نفس الدرس.
        </p>
        <button type="button" onClick={onBack} className="ds-press h-11 rounded-[14px] border border-border px-4 text-sm text-text">
          رجوع للنسب
        </button>
        <button type="button" onClick={onNext} className="ds-press h-11 rounded-[14px] bg-accent px-[18px] text-sm font-semibold text-on-accent">
          التالي: الميعاد والنشر
        </button>
      </div>

      {groups.map((g) => {
        const colorIndex = Math.max(0, order.indexOf(g.lessonId ?? -1));
        return (
          <section key={`${g.lessonId}-${g.items[0]!.id}`} className="mt-6">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold">
              <span className="size-2.5 rounded-[3px]" style={{ background: lessonColor(colorIndex) }} aria-hidden />
              <bdi dir="ltr">{g.title}</bdi>
              <span className="font-num text-sm font-normal text-text-muted">{g.items.length} سؤال</span>
            </h2>
            <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3.5">
              {g.items.map((q) => {
                const correct = q.choices.find((c) => c.is_correct)?.label ?? "—";
                return (
                  <article key={q.id} className={cn("rounded-[22px] border border-border bg-surface p-4", busy === q.id && "opacity-60")}>
                    <div className="relative flex h-[110px] items-center justify-center overflow-hidden rounded-[14px] border border-[#EFE3D6] bg-[#FBF6EF] p-3">
                      <span className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-lg bg-primary font-num text-xs text-primary-fg">{q.position}</span>
                      {q.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                        <img src={q.image_url} alt={q.prompt_text || `سؤال ${q.position}`} className="max-h-full max-w-full object-contain" loading="lazy" />
                      ) : (
                        <span dir="ltr" className="line-clamp-4 text-center font-num text-sm leading-[1.5] text-[#3A1240]">
                          {q.prompt_text}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                      <span className={cn("rounded-full px-2.5 py-1", DIFFICULTY[q.difficulty].chip)}>{DIFFICULTY[q.difficulty].label}</span>
                      <span className="text-text-muted">
                        الإجابة: <strong className="font-num text-sm text-success-fg">{correct}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => swap(q)}
                        disabled={busy !== null}
                        className="ds-press flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-text hover:border-accent disabled:opacity-50"
                      >
                        <RefreshCw size={13} aria-hidden className={busy === q.id ? "animate-spin" : undefined} /> بدّل
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
