"use client";

import Link from "next/link";
import { ArrowLeft, PlayCircle } from "lucide-react";
import { cairoDayMonth, cairoWeekdayTime, formatCairo } from "@/lib/cairo-time";
import { courseTag } from "@/lib/courses";
import { scoreTone } from "@/lib/stickers";
import { cn } from "@/lib/utils";
import type { CourseStage } from "@/lib/courses";
import type { AttendanceSummaryOut, CourseCard, ExamResult, LiveSessionCard, StudentExamCard } from "@/lib/types";

const TONE: Record<ReturnType<typeof scoreTone>, string> = {
  success: "bg-success-soft text-success-fg",
  warning: "bg-warning-soft text-warning-fg",
  danger: "bg-danger-soft text-danger-fg",
};

const card = "ds-tap ds-rise rounded-[30px] transition-[transform,translate,scale,rotate,box-shadow] duration-[350ms] ease-[var(--ease)] hover:-translate-y-[5px] hover:shadow-[0_26px_50px_-28px_rgb(58_18_64/0.4)]";

/** Pink card: the next quiz (Basics) or mock (Advanced) with its call to action. */
export function NextExamCard({ exam, stage }: { exam: StudentExamCard; stage: CourseStage | null }) {
  const kicker = stage === "advanced" ? "الموك الجاي" : stage === "basics" ? "الكويز الجاي" : "الامتحان الجاي";
  const cta = stage === "advanced" ? "ادخل الموك" : stage === "basics" ? "ابدأ الكويز" : "ابدأ الامتحان";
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

/** "كمّل من مكانك": the current course's progress and the next live session. */
export function ContinueCard({
  course,
  session,
  attendance,
}: {
  course: CourseCard | undefined;
  session: LiveSessionCard | null;
  attendance: AttendanceSummaryOut;
}) {
  if (!course && !session) return null;
  const done = course ? course.completed_count >= course.lesson_count : false;
  return (
    <section aria-label="كمّل من مكانك" className={cn(card, "bg-primary-soft p-[26px] lg:col-span-5")}>
      <h2 className="text-[17px] font-semibold">كمّل من مكانك</h2>
      {course ? (
        <Link href="/lessons" className="mt-4 flex items-center gap-3.5 rounded-[22px] bg-[var(--theme-bg)] p-[18px] text-on-dark">
          <span className="flex size-[52px] flex-none items-center justify-center rounded-2xl bg-accent text-on-accent">
            <PlayCircle size={24} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">
              <bdi dir="ltr">{course.title}</bdi>
            </span>
            <span className="block text-xs text-on-dark-muted">
              {done ? "خلصت كل الدروس" : `الدرس ${course.completed_count + 1} من ${course.lesson_count}`}
            </span>
            <span className="mt-2 block h-1.5 rounded-full bg-on-dark-line">
              <span className="block h-1.5 rounded-full bg-on-dark-accent" style={{ width: `${Math.min(100, course.progress)}%` }} />
            </span>
          </span>
        </Link>
      ) : null}
      {session ? (
        <Link href="/live" className="mt-3.5 flex items-center gap-3 rounded-[18px] bg-surface p-3.5">
          <span className="flex size-11 flex-none flex-col items-center justify-center rounded-[14px] bg-primary-soft text-[11px] leading-none text-accent">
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
            <span className="flex-none rounded-full bg-success-soft px-2.5 py-1 text-xs text-success-fg">حضورك {attendance.rate}%</span>
          ) : null}
        </Link>
      ) : null}
    </section>
  );
}

/** The student's courses as compact rows (the old dashboard's grid, in the design's card style). */
export function CoursesCard({ courses }: { courses: CourseCard[] }) {
  return (
    <section aria-label="دروسك" className={cn(card, "border border-border bg-surface p-[26px] lg:col-span-7")}>
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-semibold">دروسك</h2>
        <Link href="/lessons" className="text-[13px] text-accent">
          عرض الكل
        </Link>
      </div>
      {courses.length === 0 ? (
        <p className="mt-4 text-sm text-text-muted">لسه مفيش دروس متاحة. أول ما تدخل جروب، دروس مرحلتك هتظهر هنا.</p>
      ) : (
        <ul className="mt-3 flex flex-col">
          {courses.slice(0, 4).map((c) => (
            <li key={c.id}>
              <Link href="/lessons" className="flex items-center gap-3.5 rounded-2xl px-2.5 py-3 transition-colors hover:bg-primary-soft">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">
                    <bdi dir="ltr">{c.title}</bdi>
                  </span>
                  <span className="block text-xs text-text-muted">{courseTag(c)}</span>
                </span>
                <span className="w-28 flex-none">
                  <span className="block h-1.5 rounded-full bg-neutral-soft">
                    <span className="block h-1.5 rounded-full bg-accent" style={{ width: `${Math.min(100, c.progress)}%` }} />
                  </span>
                </span>
                <span className="w-10 flex-none text-left font-num text-sm font-bold" dir="ltr">
                  {Math.round(c.progress)}%
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
