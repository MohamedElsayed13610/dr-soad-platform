"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { usePublishExam, useUpdateExam } from "@/hooks/use-exams";
import { ApiError } from "@/lib/api";
import { fromCairoInputValue, toCairoInputValue } from "@/lib/cairo-time";
import type { AdminExamDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

const field =
  "h-[46px] w-full rounded-[14px] border border-border bg-surface px-3.5 text-[15px] text-text outline-none focus:border-accent focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--theme-accent)_15%,transparent)]";

function Label({ children }: { children: ReactNode }) {
  return <span className="text-[13px] text-text-muted">{children}</span>;
}

/** Step 3: when it opens and closes (Cairo time), attempts and pass mark; save as draft or publish. */
export function StepSchedule({ exam, onBack, backLabel = "رجوع للمعاينة" }: { exam: AdminExamDetail; onBack: () => void; backLabel?: string }) {
  const router = useRouter();
  const update = useUpdateExam(exam.id);
  const publish = usePublishExam(exam.id);
  const [startsAt, setStartsAt] = useState(toCairoInputValue(exam.starts_at));
  const [endsAt, setEndsAt] = useState(toCairoInputValue(exam.ends_at));
  const [attempts, setAttempts] = useState(String(exam.max_attempts));
  const [passing, setPassing] = useState(String(exam.passing_score));
  const [error, setError] = useState<string | null>(null);
  const pending = update.isPending || publish.isPending;
  const badRange = !!startsAt && !!endsAt && endsAt <= startsAt;

  async function save(andPublish: boolean) {
    setError(null);
    try {
      await update.mutateAsync({
        starts_at: startsAt ? fromCairoInputValue(startsAt) : null,
        ends_at: endsAt ? fromCairoInputValue(endsAt) : null,
        max_attempts: Math.min(10, Math.max(1, Number(attempts) || 1)),
        passing_score: Math.min(100, Math.max(0, Number(passing) || 0)),
      });
      if (andPublish && !exam.is_published) await publish.mutateAsync();
      toast.success(andPublish ? "اتنشر الامتحان" : "اتحفظ كمسودة");
      router.push(`/admin/exams/${exam.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "مقدرناش نحفظ، جرّبي تاني");
    }
  }

  return (
    <div className="mt-[22px] flex flex-wrap items-start gap-5">
      <section className="flex min-w-0 flex-[1_1_560px] flex-col gap-4 rounded-[22px] border border-border bg-surface p-5">
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
          <label className="flex flex-col gap-1.5">
            <Label>يفتح يوم (بتوقيت القاهرة)</Label>
            <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={cn(field, "font-num")} />
          </label>
          <label className="flex flex-col gap-1.5">
            <Label>يقفل يوم</Label>
            <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={cn(field, "font-num")} />
          </label>
          <label className="flex flex-col gap-1.5">
            <Label>عدد المحاولات</Label>
            <input inputMode="numeric" value={attempts} onChange={(e) => setAttempts(e.target.value.replace(/\D/g, "").slice(0, 2))} className={cn(field, "font-num")} />
          </label>
          <label className="flex flex-col gap-1.5">
            <Label>درجة النجاح %</Label>
            <input inputMode="numeric" value={passing} onChange={(e) => setPassing(e.target.value.replace(/\D/g, "").slice(0, 3))} className={cn(field, "font-num")} />
          </label>
        </div>
        <p className="text-xs text-text-muted">سيبهم فاضيين لو الامتحان مفتوح من غير ميعاد. الطلبة بيشوفوه بعد النشر بس.</p>
        {badRange ? <p className="text-sm text-danger-fg">ميعاد القفل لازم يبقى بعد ميعاد الفتح.</p> : null}
      </section>

      <aside className="relative min-w-[280px] flex-[0_1_340px] overflow-hidden rounded-[28px] bg-deep p-6 text-on-dark" aria-label="ملخص الامتحان">
        <div aria-hidden className="pointer-events-none absolute -left-[90px] -top-[90px] size-[260px] rounded-full bg-accent opacity-25 blur-[60px]" />
        <div className="relative">
          <div className="text-[13px] text-on-dark-accent">ملخص الامتحان</div>
          <div className="mt-1.5 font-num text-5xl font-bold leading-[1.1]">
            {exam.question_count}
            <span className="font-sans text-base font-normal text-on-dark-muted"> سؤال · {exam.duration_minutes} دقيقة</span>
          </div>
          <div className="mt-3 text-sm text-on-dark-muted">
            <bdi dir="rtl">{exam.group_name ?? exam.course_title}</bdi>
          </div>
          {error ? (
            <p role="alert" className="mt-3 rounded-xl bg-[rgb(255_123_123/0.18)] px-3 py-2 text-sm text-[#FFB1B1]">
              {error}
            </p>
          ) : null}
          <button type="button" onClick={() => save(true)} disabled={pending || badRange} className="ds-press mt-[18px] h-[50px] w-full rounded-2xl bg-accent text-base font-semibold text-on-accent disabled:opacity-50">
            {exam.is_published ? "احفظ" : "انشر الامتحان"}
          </button>
          {!exam.is_published ? (
            <button type="button" onClick={() => save(false)} disabled={pending || badRange} className="mt-2 h-11 w-full rounded-2xl bg-on-dark-tint text-sm text-on-dark disabled:opacity-50">
              احفظ كمسودة
            </button>
          ) : null}
          <button type="button" onClick={onBack} className="mt-2 h-11 w-full text-sm text-on-dark-muted underline">
            {backLabel}
          </button>
        </div>
      </aside>
    </div>
  );
}
