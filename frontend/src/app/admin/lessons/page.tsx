"use client";

import { useState } from "react";
import { StageLessonsEditor } from "@/components/lessons/stage-lessons-editor";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useStages } from "@/hooks/use-groups";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

/** الدروس (SPEC §16 D1, brief R1): the four stages as tabs, each its lessons. Replaces the old
 * courses list and course form: the admin never sees or picks a course. */
export default function AdminLessonsPage() {
  const { data: stages, error, refetch } = useStages();
  const [picked, setPicked] = useState(0);
  const current = stages?.[picked];

  if (error) return <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل المراحل، جرّبي تاني"} onRetry={() => refetch()} />;

  return (
    <div>
      <div className="text-[13px] text-text-muted">الدروس</div>
      <h1 className="mt-0.5 text-[28px] font-bold">دروس كل مرحلة</h1>

      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="tablist" aria-label="المرحلة">
        {stages
          ? stages.map((s, i) => {
              const on = i === picked;
              return (
                <button
                  key={`${s.track}-${s.stage}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setPicked(i)}
                  className={cn("ds-press min-h-11 rounded-[20px] border-2 p-4 text-right", on ? "border-accent bg-deep text-on-dark" : "border-border bg-surface text-text")}
                >
                  <div className="text-[15px] font-semibold">{s.label}</div>
                  <div className="mt-1 text-xs opacity-80">{s.course_id ? `${s.lessons_count} درس` : "محتاجة مراجعة"}</div>
                </button>
              );
            })
          : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[76px] rounded-[20px]" />)}
      </div>

      {current && current.course_id ? (
        <StageLessonsEditor key={current.course_id} courseId={current.course_id} stageLabel={current.label} />
      ) : current ? (
        <p role="alert" className="mt-5 rounded-[20px] border border-warning-fg/30 bg-warning-soft p-4 text-body-sm text-warning-fg">
          المرحلة دي متسجلة أكتر من مرة (<bdi dir="ltr">{current.duplicated.map((c) => c.title).join(" / ")}</bdi>). محتاجين نختار
          واحدة منهم قبل ما تضيفي دروس هنا، ومفيش حاجة هتتمسح من غير موافقتك.
        </p>
      ) : null}
    </div>
  );
}
