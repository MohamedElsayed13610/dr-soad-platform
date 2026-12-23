"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ExamPaper } from "@/components/objects/exam-paper";
import { PaperSkeleton } from "@/components/objects/skeletons";
import { ErrorState } from "@/components/ui/error-state";
import { useMe } from "@/hooks/use-auth";
import { useBranding } from "@/hooks/use-branding";
import { useMyExams } from "@/hooks/use-student-exams";
import { ApiError } from "@/lib/api";
import { morphName, pillOnSelected } from "@/lib/motion";
import { EXAM_TABS, examTab, examsIn, examsSummary, paperView, parseExamTab, type ExamTab } from "@/lib/student-exams";
import { cn } from "@/lib/utils";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-x-6 gap-y-[30px] pb-2";

/** «الامتحانات» (design v2 Exams.dc.html, PHASE-R R6): الحالية / متأخرة / اتسلمت with counts, the
 *  tab in the URL (`?tab=`), one paper per exam. A handed-in paper opens its report straight away (D9);
 *  a late one asks the teacher on WhatsApp to reopen it (a ready message, nothing is sent). */
export default function StudentExamsPage() {
  // The tab comes from ?tab= (useSearchParams), so the screen sits in its own Suspense boundary.
  return (
    <Suspense fallback={<Loading />}>
      <ExamsScreen />
    </Suspense>
  );
}

function Loading() {
  return (
    <div className={GRID} aria-busy="true" aria-label="بنحمّل الامتحانات">
      {[0, 1, 2].map((i) => <PaperSkeleton key={i} />)}
    </div>
  );
}

function ExamsScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = parseExamTab(params.get("tab"));
  const { data: exams, isLoading, error, refetch } = useMyExams();
  const { data: me } = useMe();
  const { data: brand } = useBranding();
  const asker = { name: me?.full_name ?? "", code: me?.student_code ?? null, whatsapp: brand?.whatsapp_url };
  const pick = (key: ExamTab) => router.replace(key === "now" ? "/exams" : `/exams?tab=${key}`, { scroll: false });
  const papers = exams ? examsIn(tab, exams) : [];
  const current = EXAM_TABS.find((t) => t.key === tab) ?? EXAM_TABS[0]!;

  return (
    <div className="flex flex-col gap-[22px]">
      <header>
        <h1 className="font-display text-[44px] font-normal leading-[1.15] sm:text-[60px]">الامتحانات</h1>
        {exams ? <p className="mt-1 font-hand text-lg text-text-muted">{examsSummary(exams)}</p> : null}
      </header>

      <div
        ref={pillOnSelected}
        role="tablist"
        aria-label="حالة الامتحان"
        className="grid w-full max-w-[520px] grid-cols-3 rounded-[20px] border border-border bg-surface p-1.5 shadow-[var(--sh)]"
      >
        {EXAM_TABS.map((t) => {
          const on = t.key === tab;
          const count = exams ? exams.filter((e) => examTab(e) === t.key).length : null;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`exams-tab-${t.key}`}
              aria-selected={on}
              aria-controls="exams-panel"
              onClick={() => pick(t.key)}
              className={cn(
                "ds-pill ds-tap flex min-h-12 items-center justify-center gap-2 rounded-[15px] text-[15px] font-bold [--pill:var(--accent)]",
                on ? "text-on-accent" : "text-text",
              )}
            >
              {t.label}
              {count != null ? (
                <span
                  dir="ltr"
                  className={cn(
                    "min-w-6 rounded-[9px] px-1.5 font-num text-[13px] font-bold",
                    on ? "bg-[var(--on-accent)] text-accent" : t.key === "late" && count ? "bg-res-wrong text-white" : "bg-surface-2 text-text",
                  )}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id="exams-panel" aria-labelledby={`exams-tab-${tab}`}>
        {error ? (
          <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الامتحانات، جرّب تاني"} onRetry={() => refetch()} />
        ) : isLoading ? (
          <Loading />
        ) : papers.length === 0 ? (
          <p className="py-12 text-center font-hand text-lg text-text-muted">{current.empty}</p>
        ) : (
          <div className={GRID}>
            {papers.map((exam, i) => {
              const v = paperView(exam, asker);
              // A paper grows into the page it opens: the exam's paper, or the report's (R5.4).
              const morph =
                v.href === `/exams/${exam.id}` ? morphName("exam", exam.id)
                : v.action === "done" && exam.latest?.attempt_id ? morphName("report", exam.latest.attempt_id)
                : undefined;
              return <ExamPaper key={exam.id} {...v} index={i} morph={morph} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
