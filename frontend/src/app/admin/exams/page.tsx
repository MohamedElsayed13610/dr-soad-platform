"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Search } from "lucide-react";
import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Label } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { StageSelect } from "@/components/courses/stage-select";
import { ExamPaper } from "@/components/objects/exam-paper";
import { parseStageKey } from "@/lib/courses";
import { useCreateExam, useExams, type ExamFilters } from "@/hooks/use-exams";
import { adminPaper, byStage, examsCount } from "@/lib/admin-exams";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

const STATES: { key: ExamFilters["state"]; label: string }[] = [
  { key: undefined, label: "الكل" },
  { key: "available", label: "مفتوح دلوقتي" },
  { key: "upcoming", label: "لسه ما بدأش" },
  { key: "draft", label: "مسودة" },
  { key: "ended", label: "خلص" },
];
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-x-6 gap-y-[30px]";

/** «الامتحانات» (PHASE-R R6): the exams as clipped papers, grouped by stage. */
export default function AdminExamsPage() {
  const router = useRouter();
  const [filters, setFilters] = useState<ExamFilters>({ page: 1, page_size: 100 });
  const [createOpen, setCreateOpen] = useState(false);

  const { data, isLoading, error, refetch } = useExams(filters);
  const createExam = useCreateExam();

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      const exam = await createExam.mutateAsync({
        title: String(form.get("title") || "").trim(),
        ...parseStageKey(String(form.get("stage_key") || "")),
        duration_minutes: Number(form.get("duration_minutes") || 30),
        passing_score: Number(form.get("passing_score") || 50),
        max_attempts: Number(form.get("max_attempts") || 1),
      });
      setCreateOpen(false);
      router.push(`/admin/exams/${exam.id}`);
    } catch {
      // surfaced via createExam.error below
    }
  }

  const shelves = byStage(data?.items ?? []);
  const filtered = !!filters.q || !!filters.state;

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="m-0 font-display text-[40px] font-normal leading-tight">الامتحانات</h1>
          <p className="mt-1 text-[15px] text-text-muted">الامتحان بيتعمل مسودة، وبعدين تضيفي الأسئلة وتنشريه.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/exams/new" className="ds-press inline-flex min-h-12 items-center rounded-[15px] bg-accent px-5 text-[15px] font-semibold text-on-accent">
            + كويز بيزكس
          </Link>
          <Link href="/admin/exams/new-mock" className="ds-press inline-flex min-h-12 items-center rounded-[15px] border border-border bg-surface px-5 text-[15px] font-semibold">
            + موك
          </Link>
          <button type="button" onClick={() => setCreateOpen(true)} className="ds-press inline-flex min-h-12 items-center rounded-[15px] border border-border bg-surface px-5 text-[15px] font-semibold">
            امتحان من الصفر
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-[1_1_260px]">
          <Search size={17} aria-hidden className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-text-muted" />
          <Input
            aria-label="دوّري على امتحان"
            className="h-12 rounded-[15px] ps-11"
            placeholder="دوّري باسم الامتحان"
            defaultValue={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value, page: 1 }))}
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="حالة الامتحان">
          {STATES.map((st) => (
            <button
              key={st.label}
              type="button"
              aria-pressed={filters.state === st.key}
              onClick={() => setFilters((f) => ({ ...f, state: st.key, page: 1 }))}
              className={cn(
                "min-h-12 rounded-[15px] border px-4 text-sm font-medium transition-colors",
                filters.state === st.key ? "border-accent bg-accent text-on-accent" : "border-border bg-surface text-text hover:border-border-strong",
              )}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الامتحانات، جرّبي تاني"} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className={GRID}>{[1, 2, 3].map((i) => <Skeleton key={i} className="h-[284px] w-full rounded-[14px]" />)}</div>
      ) : !shelves.length ? (
        <EmptyState
          icon={FileText}
          title={filtered ? "مفيش امتحان بالبيانات دي" : "لسه مفيش امتحانات"}
          description={filtered ? "جربي كلمة تانية أو شيلي الفلتر." : "اعملي أول كويز من «+ كويز بيزكس»."}
        />
      ) : (
        <>
          {shelves.map((shelf) => (
            <section key={shelf.key} aria-label={shelf.title} className="flex flex-col gap-3">
              <h2 className="m-0 flex items-baseline gap-2 font-display text-[28px] font-normal leading-tight">
                <span dir="ltr">{shelf.title}</span>
                <span className="font-sans text-sm text-text-muted">{examsCount(shelf.items.length)}</span>
              </h2>
              <div className={GRID}>
                {shelf.items.map((exam, i) => <ExamPaper key={exam.id} {...adminPaper(exam)} index={i} />)}
              </div>
            </section>
          ))}
          {(data?.total ?? 0) > (data?.page_size ?? 100) ? (
            <Pagination page={data?.page || 1} pageSize={data?.page_size || 100} total={data?.total || 0} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />
          ) : null}
        </>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>امتحان من الصفر</DialogTitle>
            <DialogDescription>بيتعمل مسودة مش منشورة، لحد ما تضيفي الأسئلة وتنشريه.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="title">اسم الامتحان</Label>
              <Input id="title" name="title" required minLength={2} placeholder="مثال: EST English Unit 3" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="stage_key">المرحلة</Label>
              <StageSelect />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="duration_minutes">المدة (دقيقة)</Label>
                <Input id="duration_minutes" name="duration_minutes" type="number" min={1} max={600} defaultValue={30} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="passing_score">النجاح من (%)</Label>
                <Input id="passing_score" name="passing_score" type="number" min={0} max={100} defaultValue={50} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="max_attempts">عدد المحاولات</Label>
                <Input id="max_attempts" name="max_attempts" type="number" min={1} max={10} defaultValue={1} />
              </div>
            </div>
            {createExam.error ? <p className="text-body-sm text-danger-fg">{(createExam.error as ApiError).message}</p> : null}
            <Button loading={createExam.isPending}>اعمليه وافتحيه</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
