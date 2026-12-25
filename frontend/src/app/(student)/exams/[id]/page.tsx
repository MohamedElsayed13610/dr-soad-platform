"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, Check, FileQuestion } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { PaperSkeleton } from "@/components/objects/skeletons";
import { useMe } from "@/hooks/use-auth";
import { useBranding } from "@/hooks/use-branding";
import { useExamPreStart, useStartExam } from "@/hooks/use-student-exams";
import { ApiError } from "@/lib/api";
import { morphHero, morphName } from "@/lib/motion";
import { examKindColor, paperActionClass } from "@/lib/objects";
import { examTab, paperView, preStartRules } from "@/lib/student-exams";
import type { ExamPreStartOut } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Before an exam (PHASE-R R6, design v2 Exams paper): the paper itself, the rules as a short checklist
 *  and one button. A handed-in exam goes straight to its report (D9); a late one shows the stamp and
 *  the WhatsApp ask; one that isn't open yet says when it opens. */
export default function ExamPreStartPage() {
  const params = useParams<{ id: string }>();
  const examId = Number(params.id);
  const router = useRouter();
  const { data: exam, isLoading, error, refetch } = useExamPreStart(Number.isInteger(examId) && examId > 0 ? examId : null);
  const report = exam && examTab(exam) === "done" && exam.latest?.attempt_id ? `/exams/attempt/${exam.latest.attempt_id}/report` : null;

  useEffect(() => {
    if (report) router.replace(report);
  }, [report, router]);

  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-5">
      <Link href="/exams" className="flex w-fit items-center gap-1.5 text-sm text-text-muted hover:text-text">
        <ArrowRight size={16} aria-hidden className="rtl-flip" /> الامتحانات
      </Link>
      {isLoading || report ? (
        <PaperSkeleton />
      ) : error || !exam ? (
        error && !(error instanceof ApiError && error.status === 404) ? (
          <ErrorState message={error instanceof ApiError ? error.message : "مقدرناش نحمّل الامتحان، اتأكد من النت وجرّب تاني"} onRetry={() => refetch()} />
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-[24px] border border-border bg-surface-2 px-6 py-14 text-center">
            <FileQuestion size={28} aria-hidden className="text-text-muted" />
            <h1 className="text-h3">الامتحان ده مش موجود أو مش متاح ليك</h1>
            <Button asChild className="mt-2"><Link href="/exams">الامتحانات</Link></Button>
          </div>
        )
      ) : (
        <Paper exam={exam} />
      )}
    </div>
  );
}

function Paper({ exam }: { exam: ExamPreStartOut }) {
  const router = useRouter();
  const startExam = useStartExam();
  const [starting, setStarting] = useState(false);
  const { data: me } = useMe();
  const { data: brand } = useBranding();
  const v = paperView(exam, { name: me?.full_name ?? "", code: me?.student_code ?? null, whatsapp: brand?.whatsapp_url });
  const color = examKindColor(v.kind);
  const canStart = exam.status === "available" || exam.status === "in_progress";

  async function start() {
    setStarting(true);
    try {
      const attempt = await startExam.mutateAsync(exam.id);
      router.push(`/exams/attempt/${attempt.attempt_id}`);
    } catch {
      setStarting(false); // the toast is shown globally
    }
  }

  return (
    <article ref={morphHero(morphName("exam", exam.id))} className="relative pt-4">
      <span aria-hidden className="absolute -top-2 left-1/2 -ml-[17px] h-6 w-[34px] rounded-t-xl border-4 border-b-0 border-obj-paper-line" />
      <span aria-hidden className="absolute left-1/2 top-1.5 z-[1] -ml-[41px] h-7 w-[82px] rounded-[8px_8px_5px_5px] bg-[linear-gradient(180deg,#6a5878_0%,#3a2b45_100%)] shadow-[0_3px_5px_rgb(0_0_0/0.35),inset_0_1px_0_rgb(255_255_255/0.3)]" />
      <div
        className="relative flex flex-col gap-3 rounded-[18px] border-t-[12px] bg-obj-paper px-5 pb-6 pt-9 text-obj-paper-ink shadow-[var(--fsh),-7px_8px_0_-2px_var(--obj-paper-2)] sm:px-8"
        style={{ borderTopColor: color }}
      >
        <div className="flex items-center justify-between gap-2 text-[13px]">
          <span dir="ltr" className="rounded-[9px] px-3 py-[3px] font-bold text-white" style={{ background: color }}>{v.kind === "mock" ? "Mock" : "Quiz"}</span>
          {v.state ? <span className="text-obj-paper-muted">{v.state}</span> : null}
        </div>
        <h1 dir="ltr" className="text-right font-display text-[34px] font-normal leading-tight sm:text-[42px]">{exam.title}</h1>
        <p className="text-sm text-obj-paper-muted">{v.meta}</p>
        {exam.description ? <p className="whitespace-pre-line text-[15px] leading-relaxed">{exam.description}</p> : null}
        <p className="border-t border-dashed border-obj-paper-line pt-3 text-sm font-semibold">{v.when}</p>

        {canStart ? (
          <ul aria-label="قبل ما تبدأ" className="flex flex-col gap-2.5 py-1">
            {preStartRules(exam).map((rule) => (
              <li key={rule} className="flex items-start gap-2.5 text-[15px] leading-relaxed">
                <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-obj-paper-ink text-obj-paper">
                  <Check size={14} strokeWidth={3} />
                </span>
                {rule}
              </li>
            ))}
          </ul>
        ) : null}

        {canStart ? (
          <Button onClick={start} loading={starting} className={cn("mt-2 min-h-[52px] rounded-[14px] border-2 text-base font-bold", paperActionClass("go"))}>
            {v.cta}
          </Button>
        ) : v.external && v.href ? (
          <a href={v.href} target="_blank" rel="noopener noreferrer" className={cn("mt-2 flex min-h-[52px] items-center justify-center rounded-[14px] border-2 text-base font-bold", paperActionClass("quiet"))}>
            {v.cta}
          </a>
        ) : (
          <p className={cn("mt-2 flex min-h-[52px] items-center justify-center rounded-[14px] border-2 text-base font-bold", paperActionClass("quiet"))}>{v.cta}</p>
        )}

        {v.late ? (
          <span className="ds-stamp absolute left-4 top-5 -rotate-6 rounded-[10px] border-[3px] border-[#B3261E] bg-obj-paper px-3 py-px font-display text-[21px] leading-normal text-[#B3261E]">
            فات ميعاده
          </span>
        ) : null}
      </div>
    </article>
  );
}
