"use client";

import Link from "next/link";
import { ArrowLeft, PlayCircle } from "lucide-react";
import { cairoDayMonth, cairoWeekdayTime, formatCairo } from "@/lib/cairo-time";
import { scoreTone } from "@/lib/stickers";
import { nextExamWords } from "@/lib/student-home";
import { cn } from "@/lib/utils";
import { STAGE_LABEL, type CourseStage } from "@/lib/courses";
import { morphCard, morphName } from "@/lib/motion";
import type { AttendanceSummaryOut, ExamResult, LiveSessionCard, NextLessonOut, StudentExamCard } from "@/lib/types";

const TONE: Record<ReturnType<typeof scoreTone>, string> = {
  success: "bg-success-soft text-success-fg",
  warning: "bg-warning-soft text-warning-fg",
  danger: "bg-danger-soft text-danger-fg",
};

const card = "ds-tap ds-rise rounded-[30px] transition-[transform,translate,scale,rotate,box-shadow] duration-[350ms] ease-[var(--ease)] hover:-translate-y-[5px] hover:shadow-[0_26px_50px_-28px_rgb(58_18_64/0.4)]";

/** Pink card: the next quiz or mock with its call to action. */
export function NextExamCard({ exam, stage }: { exam: StudentExamCard; stage: CourseStage | null }) {
  const { kicker, cta } = nextExamWords(exam.kind, stage);
  const meta = [`${exam.question_count} سؤال`, `${exam.duration} دقيقة`, exam.ends_at ? `مفتوح لحد ${cairoWeekdayTime(exam.ends_at)}` : null].filter(Boolean).join(" · ");
  return (
    <section aria-label={kicker} className={cn(card, "relative min-h-[240px] overflow-hidden bg-accent p-7 text-on-accent lg:col-span-5")}>
      <div aria-hidden className="pointer-events-none absolute -bottom-20 -left-[50px] size-[220px] rounded-full bg-white opacity-[0.12]" />
      <div className="flex items-center gap-2 text-[13px] opacity-90">
        <span aria-hidden className="size-[9px] animate-pulse rounded-full bg-white" />
        {kicker}
      </div>
      <h2 className="mb-1 mt-3 text-[26px] font-bold">
        <bdi dir="ltr">{exam.title}</bdi>
      </h2>
      <div className="text-[15px] opacity-90">{meta}</div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-white/20 px-3 py-1">
          <bdi dir="ltr">{exam.course_title}</bdi>
        </span>
      </div>
      <Link
        href={`/exams/${exam.id}`}
        className="ds-tap relative mt-[22px] inline-flex items-center gap-2 rounded-full bg-deep px-6 py-[13px] font-semibold text-on-dark transition-[transform,translate,scale,rotate,box-shadow] duration-[250ms] hover:-translate-y-0.5 hover:scale-[1.03] hover:shadow-[0_12px_26px_-10px_rgb(42_12_48/0.6)]"
      >
        {cta} <ArrowLeft size={18} aria-hidden />
      </Link>
    </section>
  );
}

/** "آخر كويزات" / "آخر موك": latest results with the design's score chips. */
export function ResultsCard({ results, stage }: { results: ExamResult[]; stage: CourseStage | null }) {
  const title = stage === "advanced" ? "آخر موك" : stage === "basics" ? "آخر كويزات" : "آخر النتائج";
  return (
    <section aria-label={title} className={cn(card, "border border-border bg-surface p-[26px] lg:col-span-7")}>
      <h2 className="text-[17px] font-semibold">{title}</h2>
      <ul className="mt-3 flex flex-col">
        {results.map((r) => (
          <li key={r.attempt_id} className="flex items-center gap-3.5 rounded-2xl px-2.5 py-3 transition-colors hover:bg-primary-soft">
            <span className={cn("flex size-11 flex-none items-center justify-center rounded-[14px] font-num text-sm font-bold", TONE[scoreTone(r.percentage)])} dir="ltr">
              {Math.round(r.percentage)}%
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium">
                <bdi dir="ltr">{r.exam_title}</bdi>
              </span>
              <span className="block text-xs text-text-muted">{r.submitted_at ? formatCairo(r.submitted_at) : ""}</span>
            </span>
            <strong className="font-num text-lg" dir="ltr">
              {r.score_points} / {r.total_points}
            </strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** «كمّل من مكانك» (PHASE-R R6): the next lesson notebook of her stage, and the next live session. */
export function ContinueCard({
  lesson,
  seen,
  total,
  session,
  attendance,
}: {
  lesson: NextLessonOut | null | undefined;
  seen: number;
  total: number;
  session: LiveSessionCard | null;
  attendance: AttendanceSummaryOut;
}) {
  if (!total && !session) return null;
  return (
    <section aria-label="كمّل من مكانك" className={cn(card, "bg-primary-soft p-[22px] sm:p-[26px] lg:col-span-12")}>
      <h2 className="font-display text-2xl font-normal">كمّل من مكانك</h2>
      <div className="mt-4 grid gap-3.5 lg:grid-cols-2">
        {total ? (
          <Link
            href={lesson ? `/lessons/${lesson.id}` : "/lessons"}
            onClick={lesson ? morphCard(morphName("lesson", lesson.id)) : undefined}
            className="flex items-center gap-3.5 rounded-[22px] bg-[var(--theme-bg)] p-[18px] text-on-dark"
          >
            <span className="flex size-[52px] flex-none items-center justify-center rounded-2xl bg-accent text-on-accent">
              <PlayCircle size={24} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              {lesson ? (
                <>
                  <span dir="ltr" className="block truncate text-right text-[15px] font-semibold">
                    Lesson {lesson.number} · {lesson.title}
                  </span>
                  <span className="block text-xs text-on-dark-muted">
                    {lesson.state === "mid" ? `وقفت عند ${lesson.percent}%، كمّل من مكانك` : "الدرس الجاي"}
                  </span>
                </>
              ) : (
                <>
                  <span className="block text-[15px] font-semibold">خلصت كل دروس مرحلتك</span>
                  <span className="block text-xs text-on-dark-muted">تقدر تراجع أي درس من «الدروس»</span>
                </>
              )}
              <span className="mt-2 flex items-center gap-2 text-xs text-on-dark-muted">
                <span aria-hidden className="block h-1.5 flex-1 rounded-full bg-on-dark-line">
                  <span className="block h-1.5 rounded-full bg-on-dark-accent" style={{ width: `${Math.round((100 * seen) / total)}%` }} />
                </span>
                <span className="flex-none">شفت {seen} من {total}</span>
              </span>
            </span>
          </Link>
        ) : null}
        {session ? (
          <Link href="/live" className="flex items-center gap-3 rounded-[18px] bg-surface p-3.5">
            <span className="flex size-12 flex-none flex-col items-center justify-center rounded-[14px] bg-primary-soft text-xs leading-none text-primary-soft-fg">
              <strong className="font-num text-[17px] text-text">{cairoDayMonth(session.starts_at).day}</strong>
              {cairoDayMonth(session.starts_at).month}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                <bdi dir="ltr">{session.title}</bdi>
              </span>
              <span className="block text-xs text-text-muted">{cairoWeekdayTime(session.starts_at)} · لايف على المنصة</span>
            </span>
            {attendance.total > 0 ? (
              <span className="flex-none rounded-full bg-success-soft px-2.5 py-1 text-xs text-success-fg">
                {/* Foundation rule 1.3.10: the rate is over her current stage's sessions, and says so. */}
                حضورك{attendance.stage ? ` في ${STAGE_LABEL[attendance.stage]}` : ""} {attendance.rate}%
              </span>
            ) : null}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
