"use client";

import { PlayCircle } from "lucide-react";
import { LessonNotebook } from "@/components/objects/lesson-notebook";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { NotebookSkeleton } from "@/components/objects/skeletons";
import { useMyLessons } from "@/hooks/use-my-courses";
import { ApiError } from "@/lib/api";
import { seenLine } from "@/lib/lessons";
import type { LessonCard } from "@/lib/types";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-x-[26px] gap-y-[34px]";

/** «الدروس» (design v2 Lessons.dc.html): her stage's notebooks, then «مراجعة» for an Advanced student (D5). */
export default function LessonsPage() {
  const { data, isLoading, error, refetch } = useMyLessons();
  // R3: what a first full watch pays ("+N" tags); none when the teacher switched it off.
  const gain = data?.lesson_points ? data.lesson_points : null;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[44px] font-bold leading-tight sm:text-[60px]">الدروس</h1>
        {data ? <p className="mt-1 text-lg font-semibold text-text-muted">{seenLine(data.seen, data.total, gain)}</p> : null}
      </header>

      {error ? <ErrorState message={error instanceof ApiError ? error.message : "مش قادرين نحمّل الدروس دلوقتي"} onRetry={() => refetch()} /> : null}

      {isLoading ? (
        <div className={GRID} aria-busy="true" aria-label="بنحمّل الدروس">{Array.from({ length: 8 }, (_, i) => <NotebookSkeleton key={i} />)}</div>
      ) : data && data.lessons.length === 0 && data.review.length === 0 ? (
        <EmptyState icon={PlayCircle} title="لسه مفيش دروس" description="الدروس المسجلة لمرحلتك هتظهر هنا." />
      ) : data ? (
        <>
          <Notebooks cards={data.lessons} gain={gain} />
          {data.review.length ? (
            <section aria-labelledby="review-title" className="flex flex-col gap-4 pt-4">
              <h2 id="review-title" className="text-[28px] font-bold">مراجعة</h2>
              <Notebooks cards={data.review} gain={gain} />
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Notebooks({ cards, gain }: { cards: LessonCard[]; gain: number | null }) {
  return (
    <div className={`${GRID} pb-2`}>
      {cards.map((card, i) => <LessonNotebook key={card.id} card={card} gain={gain} index={i} />)}
    </div>
  );
}
