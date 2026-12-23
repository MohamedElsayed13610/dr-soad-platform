"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useMistakes, useStartPractice } from "@/hooks/use-mistakes";
import { ApiError } from "@/lib/api";
import { DEFAULT_COUNT, available, clampCount, groupByLesson, headline, sourceParts, streakDots, toggle } from "@/lib/mistakes";
import type { MistakeItem, MistakeLesson, MistakesOut } from "@/lib/types";
import { cn } from "@/lib/utils";

// SPEC §7 / design Student-Mistakes.
export default function MistakesPage() {
  const { data, isLoading, error, refetch } = useMistakes();

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل أخطائك، جرّب تاني"} onRetry={() => refetch()} />;
  if (isLoading || !data) {
    return (
      <div>
        <Skeleton className="h-20 w-full max-w-xl" />
        <div className="mt-5 flex flex-wrap gap-5">
          <Skeleton className="h-80 min-w-[290px] flex-[0_1_360px] rounded-[30px]" />
          <Skeleton className="h-80 min-w-0 flex-[1_1_600px] rounded-[22px]" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <Header data={data} />
      {data.open_count === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={BookCheck}
            title={data.resolved_count ? "قفلت كل أخطائك" : "لسه مفيش أخطاء"}
            description={
              data.resolved_count
                ? "كل سؤال غلطت فيه حلّيته صح مرتين. أي غلطة جديدة في امتحان هتظهر هنا."
                : "أي سؤال تغلط فيه أو تسيبه في امتحان هييجي هنا عشان تراجعه."
            }
          />
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap items-start gap-5">
          <PracticeCard lessons={data.lessons} />
          <section className="flex min-w-0 flex-[1_1_600px] flex-col gap-[18px]" aria-label="الأسئلة">
            {groupByLesson(data.lessons, data.items).map(({ lesson, items }) => (
              <div key={lesson.lesson_id}>
                <div className="mb-2.5 flex items-center gap-2.5">
                  <strong className="text-[17px]">
                    <bdi dir="ltr">{lesson.title}</bdi>
                  </strong>
                  <span className="rounded-full bg-danger-soft px-2.5 py-[3px] text-xs text-danger-fg">{lesson.open} سؤال</span>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-2.5">
                  {items.map((item) => (
                    <MistakeCard key={item.id} item={item} needed={data.resolve_streak} />
                  ))}
                </div>
              </div>
            ))}
            {data.items_capped ? (
              <p className="text-center text-sm text-text-muted">بنعرض أحدث {data.items.length} سؤال · الكويز بيختار من كلهم</p>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}

function Header({ data }: { data: MistakesOut }) {
  return (
    <header className="flex flex-wrap items-end gap-4">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-text-muted">أخطائي</div>
        <h1 className="mt-1 font-display text-[34px] font-normal leading-tight sm:text-[44px]">{headline(data.open_count)}</h1>
        <p className="mt-1 text-[13px] text-text-muted">كل سؤال بتغلط فيه في أي امتحان بييجي هنا · لما تحله صح مرتين بيخرج لوحده</p>
      </div>
      <div className="flex gap-2.5">
        <Counter value={data.resolved_count} label="قفلتهم" className="bg-success-soft text-success-fg" />
        <Counter value={data.open_count} label="لسه" className="bg-danger-soft text-danger-fg" />
      </div>
    </header>
  );
}

function Counter({ value, label, className }: { value: number; label: string; className: string }) {
  return (
    <div className={cn("rounded-[18px] px-4 py-2.5 text-center", className)}>
      <div className="font-num text-2xl font-bold">{value}</div>
      <div className="text-xs">{label}</div>
    </div>
  );
}

function PracticeCard({ lessons }: { lessons: MistakeLesson[] }) {
  const router = useRouter();
  const start = useStartPractice();
  // Every lesson starts picked, as in the design; at least one always stays picked.
  const [picked, setPicked] = useState<number[]>(() => lessons.map((l) => l.lesson_id));
  const [wanted, setWanted] = useState(DEFAULT_COUNT);
  // Lessons can disappear after a review quiz closes their last question.
  const chosen = picked.filter((id) => lessons.some((l) => l.lesson_id === id));
  const ids = chosen.length ? chosen : lessons.slice(0, 1).map((l) => l.lesson_id);
  const max = available(lessons, ids);
  const count = clampCount(wanted, max);

  const begin = () =>
    start.mutate(
      { lesson_ids: ids, count },
      { onSuccess: (attempt) => router.push(`/exams/attempt/${attempt.attempt_id}`) },
    );

  return (
    <aside className="ds-rise relative min-w-[290px] flex-[0_1_360px] overflow-hidden rounded-[30px] bg-deep p-6 text-on-dark">
      <div aria-hidden className="pointer-events-none absolute -left-20 -top-[100px] size-[260px] rounded-full bg-accent opacity-[0.28] blur-[55px]" />
      <h2 className="relative text-[19px] font-bold">اعمل كويز مراجعة</h2>
      <div className="relative mt-1 text-[13px] text-on-dark-muted">من الدروس اللي تختارها</div>

      <div className="relative mt-4 flex flex-wrap gap-1.5" role="group" aria-label="الدروس">
        {lessons.map((l) => {
          const on = ids.includes(l.lesson_id);
          return (
            <button
              key={l.lesson_id}
              type="button"
              aria-pressed={on}
              onClick={() => setPicked(toggle(ids, l.lesson_id))}
              className={cn(
                "ds-press min-h-11 rounded-full border px-3.5 text-sm transition-colors",
                on ? "border-accent bg-accent text-on-accent" : "border-on-dark-line bg-on-dark-tint text-on-dark hover:border-on-dark-accent",
              )}
            >
              <bdi dir="ltr">{l.title}</bdi> · <span className="font-num">{l.open}</span>
            </button>
          );
        })}
      </div>

      <div className="relative mt-[18px] flex justify-between text-[13px]">
        <span>عدد الأسئلة</span>
        <strong className="font-num">{count}</strong>
      </div>
      <label className="relative mt-1.5 block">
        <span className="sr-only">عدد الأسئلة</span>
        <input
          type="range"
          min={1}
          max={Math.max(1, max)}
          step={1}
          value={count}
          onChange={(e) => setWanted(Number(e.target.value))}
          className="h-11 w-full accent-accent"
        />
      </label>
      <div className="relative text-xs text-on-dark-accent">متاح {max} سؤال من الدروس اللي اخترتها</div>

      <button
        type="button"
        onClick={begin}
        disabled={start.isPending || max === 0}
        className="ds-press relative mt-[18px] flex h-[50px] w-full items-center justify-center rounded-2xl bg-accent text-base font-bold text-on-accent disabled:opacity-60"
      >
        {start.isPending ? "بنجهّز الكويز…" : "ابدأ المراجعة"}
      </button>
    </aside>
  );
}

function MistakeCard({ item, needed }: { item: MistakeItem; needed: number }) {
  const source = sourceParts(item);
  return (
    <div className="ds-rise flex flex-col rounded-[22px] border border-border bg-surface p-4">
      {item.prompt_text ? (
        <p dir="ltr" className="line-clamp-4 text-left font-num text-sm leading-[1.6]">
          {item.prompt_text}
        </p>
      ) : null}
      {item.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
        <img src={item.image_url} alt="السؤال" loading="lazy" className={cn("max-h-40 w-auto max-w-full self-start rounded-lg object-contain", item.prompt_text && "mt-2")} />
      ) : null}
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
        <span className="rounded-full bg-danger-soft px-2.5 py-1 text-danger-fg">
          {item.your_label ? <>إجابتك <span className="font-num">{item.your_label}</span></> : "سبته من غير حل"}
        </span>
        {item.correct_label ? (
          <span className="rounded-full bg-success-soft px-2.5 py-1 text-success-fg">
            الصح <span className="font-num">{item.correct_label}</span>
          </span>
        ) : null}
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs text-text-muted">
        <span className="flex min-w-0" title={source.title + source.question}>
          <bdi dir="ltr" className="truncate">{source.title}</bdi>
          <span className="flex-none whitespace-pre">{source.question}</span>
        </span>
        <span className="flex flex-none items-center gap-1" aria-label={`اتحل صح ${item.correct_streak} من ${needed}`}>
          اتحل صح
          {streakDots(item.correct_streak, needed).map((on, i) => (
            <span key={i} aria-hidden className={cn("size-3 rounded-full", on ? "bg-res-correct" : "bg-border")} />
          ))}
        </span>
      </div>
    </div>
  );
}
