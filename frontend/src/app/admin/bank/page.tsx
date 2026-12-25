"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { BulkPanel } from "@/components/bank/bulk-panel";
import { ImportDialog } from "@/components/bank/import-dialog";
import { QuestionCard } from "@/components/bank/question-card";
import { QuestionDialog } from "@/components/bank/question-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useBankLessons, useBankQuestions, useDeleteBankQuestion, type BankFilters } from "@/hooks/use-bank";
import { ApiError } from "@/lib/api";
import type { CourseTrack } from "@/lib/courses";
import { pillOnSelected } from "@/lib/motion";
import type { BankQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | "easy" | "medium" | "hard" | "real";
const FILTERS: [Filter, string][] = [
  ["all", "الكل"],
  ["easy", "سهل"],
  ["medium", "متوسط"],
  ["hard", "صعب"],
  ["real", "من امتحان حقيقي"],
];

/** Question bank (design/Admin-Bank.dc.html, SPEC §5): lessons of the track's Basics course with
 *  counts, filter chips, question cards, and the three ways to add questions. */
export default function BankPage() {
  const [track, setTrack] = useState<CourseTrack>("est");
  const [picked, setPicked] = useState<number | "none" | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<BankQuestion | "new" | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deleting, setDeleting] = useState<BankQuestion | null>(null);
  const lessons = useBankLessons(track);
  const remove = useDeleteBankQuestion();

  const all = lessons.data?.courses.flatMap((c) => c.lessons) ?? [];
  const lessonId: number | "none" | null =
    picked === "none" ? (lessons.data?.no_lesson_count ? "none" : all[0]?.id ?? null) : all.some((l) => l.id === picked) ? picked : all[0]?.id ?? null;
  const active = typeof lessonId === "number" ? all.find((l) => l.id === lessonId) : undefined;
  const filters: BankFilters = {
    track,
    lessonId,
    difficulty: filter === "easy" || filter === "medium" || filter === "hard" ? filter : undefined,
    source: filter === "real" ? "real_exam" : undefined,
  };
  const questions = useBankQuestions(filters, lessonId !== null);
  const title = lessonId === "none" ? "من غير درس" : active?.title ?? "بنك الأسئلة";
  const count = lessonId === "none" ? lessons.data?.no_lesson_count ?? 0 : active?.count ?? 0;

  function switchTrack(t: CourseTrack) {
    setTrack(t);
    setPicked(null);
    setBulkOpen(false);
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      const out = await remove.mutateAsync(deleting.id);
      toast.success(out.archived ? "السؤال اتشال من البنك (متساب في الامتحانات اللي استخدمته)" : "اتمسح السؤال");
      setDeleting(null);
    } catch {
      // global toast
    }
  }

  const noCourse = lessons.data && all.length === 0 && !lessons.data.no_lesson_count;

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <div className="relative min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-4">
          <div className="w-full min-w-0 lg:w-auto lg:flex-1">
            <div className="text-[13px] text-text-muted">بنك الأسئلة · {track.toUpperCase()}</div>
            <h1 className="m-0 mt-0.5 font-display text-[36px] font-normal leading-tight">
              <bdi dir={lessonId === "none" ? "rtl" : "ltr"}>{title}</bdi>{" "}
              <span className="font-num font-sans text-lg font-bold text-accent">{count} سؤال</span>
            </h1>
          </div>
          <button type="button" disabled={!lessons.data || !!noCourse} onClick={() => setImportOpen(true)} className="ds-press min-h-12 rounded-[15px] border border-border bg-surface px-4 text-sm font-semibold text-text disabled:opacity-50">
            استوردي من Excel
          </button>
          <button type="button" disabled={typeof lessonId !== "number"} onClick={() => setBulkOpen(true)} className="ds-press min-h-12 rounded-[15px] border border-border bg-surface px-4 text-sm font-semibold text-text disabled:opacity-50">
            ارفعي صور + مفتاح إجابة
          </button>
          <button type="button" disabled={!lessons.data || !!noCourse} onClick={() => setEditing("new")} className="ds-press min-h-12 rounded-[15px] bg-accent px-[18px] text-sm font-semibold text-on-accent disabled:opacity-50">
            + سؤال جديد
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2" role="toolbar" aria-label="فلترة الأسئلة">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn("min-h-11 rounded-full border px-4 text-sm transition-colors", filter === key ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface text-text")}
            >
              {label}
            </button>
          ))}
        </div>

        {bulkOpen && typeof lessonId === "number" ? (
          <div className="mt-4 lg:mt-0">
            <BulkPanel key={lessonId} lessonId={lessonId} lessonName={active?.title ?? ""} onClose={() => setBulkOpen(false)} />
          </div>
        ) : null}

        {lessons.error ? (
          <div className="mt-6">
            <ErrorState message={lessons.error instanceof ApiError ? lessons.error.message : "مقدرناش نحمّل البنك، جرّبي تاني"} onRetry={() => lessons.refetch()} />
          </div>
        ) : noCourse ? (
          <p className="mt-6 rounded-[22px] border-[1.5px] border-dashed border-border p-6 text-sm text-text-muted">
            لسه مفيش دروس في <bdi dir="ltr">{track.toUpperCase()}</bdi> · بيزكس. البنك بيتقسم على دروس البيزكس،{" "}
            <Link href="/admin/lessons" className="text-accent">
              ضيفي الدروس
            </Link>{" "}
            الأول.
          </p>
        ) : questions.isLoading || !lessons.data ? (
          <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3.5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-[210px] rounded-[22px]" />
            ))}
          </div>
        ) : questions.error ? (
          <div className="mt-6">
            <ErrorState message={questions.error instanceof ApiError ? questions.error.message : "مقدرناش نحمّل الأسئلة، جرّبي تاني"} onRetry={() => questions.refetch()} />
          </div>
        ) : questions.data?.items.length ? (
          <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3.5">
            {questions.data.items.map((q, i) => (
              <QuestionCard key={q.id} q={q} delay={Math.min(i, 8) * 40} onEdit={() => setEditing(q)} onDelete={() => setDeleting(q)} />
            ))}
          </div>
        ) : (
          <p className="mt-6 rounded-[22px] border-[1.5px] border-dashed border-border p-6 text-sm text-text-muted">
            {filter === "all" ? "لسه مفيش أسئلة في الدرس ده. ضيفي سؤال، أو ارفعي صور الأسئلة مع مفتاح الإجابة، أو استورديها من Excel." : "مفيش أسئلة بالفلتر ده."}
          </p>
        )}
      </div>

      <aside aria-label="الدروس" className="order-first rounded-[22px] border border-border bg-surface p-3 lg:sticky lg:top-6 lg:order-none lg:w-[270px] lg:flex-none lg:p-4">
        <div ref={pillOnSelected} className="mb-3 flex rounded-full bg-primary-soft p-1" role="tablist" aria-label="الامتحان">
          {(["est", "sat"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={track === t}
              onClick={() => switchTrack(t)}
              className={cn("ds-pill min-h-11 flex-1 rounded-full text-sm font-semibold [--pill:var(--primary)]", track === t ? "text-primary-fg" : "text-text-muted")}
            >
              {t.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="px-2 pb-2 text-xs font-semibold text-text-muted">الدروس</div>
        {lessons.isLoading ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : (
          <div className="flex gap-1 overflow-x-auto pb-1 lg:max-h-[calc(100vh-220px)] lg:flex-col lg:overflow-y-auto lg:overflow-x-visible">
            {lessons.data?.courses.map((course) => (
              <div key={course.id} className="contents">
                {lessons.data!.courses.length > 1 ? (
                  <div className="hidden px-2 pt-2 text-xs text-text-subtle lg:block">
                    <bdi dir="ltr">{course.title}</bdi>
                  </div>
                ) : null}
                {course.lessons.map((l) => (
                  <LessonItem key={l.id} title={l.title} count={l.count} active={l.id === lessonId} onPick={() => { setPicked(l.id); setBulkOpen(false); }} />
                ))}
              </div>
            ))}
            {lessons.data?.no_lesson_count ? (
              <LessonItem title="من غير درس" count={lessons.data.no_lesson_count} active={lessonId === "none"} arabic onPick={() => { setPicked("none"); setBulkOpen(false); }} />
            ) : null}
          </div>
        )}
      </aside>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        {editing && lessons.data ? (
          <QuestionDialog
            key={editing === "new" ? "new" : editing.id}
            lessons={lessons.data}
            lessonId={typeof lessonId === "number" ? lessonId : null}
            question={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        {importOpen ? <ImportDialog track={track} lessonId={typeof lessonId === "number" ? lessonId : null} lessonName={active?.title ?? null} onDone={() => setImportOpen(false)} /> : null}
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="تمسحي السؤال ده؟"
        destructive
        loading={remove.isPending}
        onConfirm={confirmDelete}
        description={deleting?.used_in_exams ? `مستخدم في ${deleting.used_in_exams} امتحان: هيتشال من البنك بس هيفضل في الامتحانات دي.` : "هيتمسح نهائي هو وصورته."}
      />
    </div>
  );
}

function LessonItem({ title, count, active, arabic, onPick }: { title: string; count: number; active: boolean; arabic?: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-current={active ? "true" : undefined}
      onClick={onPick}
      className={cn(
        "flex min-h-11 flex-none items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
        active ? "bg-primary text-primary-fg" : "hover:bg-primary-soft",
      )}
    >
      <bdi dir={arabic ? "rtl" : "ltr"} className="truncate">
        {title}
      </bdi>
      <span className={cn("rounded-full px-[9px] py-0.5 font-num text-xs", active ? "bg-accent text-on-accent" : "bg-primary-soft text-text")}>{count}</span>
    </button>
  );
}
