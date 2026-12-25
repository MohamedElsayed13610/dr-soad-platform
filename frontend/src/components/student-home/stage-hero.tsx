"use client";

import Image from "next/image";
import { Check } from "lucide-react";
import { cairoHour } from "@/lib/cairo-time";
import { stageLabel } from "@/lib/courses";
import { cn } from "@/lib/utils";
import { heroTitle } from "@/lib/student-home";
import type { CourseCard, PointsCardOut } from "@/lib/types";

// Until P3 brings the weak-topic tip of the design ("Ratios لسه محتاج شغل…"), a line per stage
// (DECISIONS P1-21).
function tipFor(points: PointsCardOut | null): string {
  if (points?.stage === "advanced") return "راجع أخطاءك في الموك اللي فات قبل الموك الجاي.";
  if (points?.stage === "basics") return "حل الكويز بعد كل درس، وكل نقطة بتقربك من الستيكر الجاي.";
  return "أول ما تتضاف لجروب هتلاقي مرحلتك ونقطك هنا.";
}

function Stop({ label, state, children }: { label: string; state: "done" | "now" | "next" | "goal"; children: React.ReactNode }) {
  return (
    <div className="ds-tap flex flex-none flex-col items-center gap-1.5 transition-transform duration-300 hover:scale-[1.08]">
      <span
        className={cn(
          "flex size-[46px] items-center justify-center rounded-full border-2 font-num font-bold",
          state === "done" && "border-accent bg-accent text-on-accent",
          state === "now" && "border-accent text-on-dark",
          state === "next" && "border-on-dark-line text-on-dark-muted",
          state === "goal" && "border-dashed border-on-dark-line text-xs text-on-dark-accent",
        )}
      >
        {children}
      </span>
      <span className="text-[13px]">{label}</span>
    </div>
  );
}

/** The dark hero of design/Student-Home: greeting, current stage, the Basics → Advanced → exam path. */
export function StageHero({ firstName, points, course }: { firstName: string; points: PointsCardOut | null; course: CourseCard | undefined }) {
  const greeting = cairoHour() < 12 ? "صباح الخير" : "مساء الخير";
  const advanced = points?.stage === "advanced";
  // The stage's name («EST · بيزكس»), never the course's title (R1); older data without a stage keeps the title.
  const stageName = points?.track && points.stage ? stageLabel(points.track, points.stage) : points?.course_title;
  // Foundation rule 1.3.6: the Basics stop is ticked only when every Basics lesson is watched,
  // also after she moved to Advanced (the bar then shows how much of Basics she watched).
  const basicsDone = advanced
    ? (points?.basics_total ? Math.round((points.basics_done / points.basics_total) * 100) : 0)
    : course && course.lesson_count ? Math.round((course.completed_count / course.lesson_count) * 100) : 0;
  const basicsComplete = advanced && !!points?.basics_total && points.basics_done >= points.basics_total;

  return (
    <section className="ds-rise relative col-span-full flex flex-wrap items-center gap-7 overflow-hidden rounded-[34px] bg-deep px-6 py-7 text-on-dark sm:px-9 sm:py-[30px]">
      <div aria-hidden className="pointer-events-none absolute -left-[100px] -top-[180px] size-[420px] rounded-full bg-accent opacity-30 blur-[70px]" />
      <div className="relative min-w-0 flex-[1_1_520px]">
        <div className="text-sm text-on-dark-accent">
          {greeting} يا {firstName}
          {stageName ? (
            <>
              {" · "}
              <bdi dir="ltr">{stageName}</bdi>
            </>
          ) : null}
        </div>
        <h1 className="mb-[18px] mt-1.5 text-[24px] font-bold leading-[1.3] sm:text-[30px]">{heroTitle(points, course)}</h1>
        {points?.stage ? (
          <div className="flex max-w-[560px] items-center" aria-label="مرحلتك">
            <Stop label="البيزكس" state={basicsComplete ? "done" : "now"}>{basicsComplete ? <Check size={20} aria-hidden /> : "1"}</Stop>
            <div className="mx-2.5 mb-[26px] h-1.5 flex-1 rounded-full bg-on-dark-line">
              <div className="h-1.5 rounded-full bg-accent" style={{ width: `${basicsDone}%` }} />
            </div>
            <Stop label="الأدفانسد · موك" state={advanced ? "now" : "next"}>2</Stop>
            <div className="mx-2.5 mb-[26px] h-1.5 flex-1 rounded-full bg-on-dark-line" />
            <Stop label="الامتحان" state="goal">800</Stop>
          </div>
        ) : null}
      </div>
      <div className="relative flex flex-[0_1_440px] items-end gap-3">
        <div className="max-w-[300px] rounded-[22px_22px_6px_22px] bg-primary-soft px-[18px] py-3.5 text-[15px] leading-[1.7] text-text">
          <div className="text-xs font-semibold text-accent-fg">د. سعاد بتقولك</div>
          {tipFor(points)}
        </div>
        <div className="size-24 flex-none overflow-hidden rounded-full border-[3px] border-[var(--brand-200)] bg-accent">
          <Image src="/dr-soad.png" alt="د. سعاد حسن" width={120} height={156} className="-ml-3 mt-1 w-[120px] max-w-none" />
        </div>
      </div>
    </section>
  );
}
