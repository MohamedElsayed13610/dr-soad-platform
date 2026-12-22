import { Fragment } from "react";
import { cn } from "@/lib/utils";

const STEPS = ["الدروس والنسب", "معاينة الأسئلة", "الميعاد والنشر"];

/** Design Admin-Builder: breadcrumb, title and the three step pills (the mock uses its own steps). */
export function BuilderHeader({
  step, title = "امتحان بيزكس جديد", steps = STEPS, crumb,
}: { step: 1 | 2 | 3; title?: string; steps?: readonly string[]; crumb?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3.5">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-text-muted">الامتحانات / {crumb ?? (step === 1 && title === "امتحان بيزكس جديد" ? "جديد" : "بيزكس")}</div>
        <h1 className="mt-0.5 text-[28px] font-bold">
          <bdi>{title}</bdi>
        </h1>
      </div>
      <ol className="flex flex-wrap items-center gap-1.5 text-[13px]" aria-label="خطوات الامتحان">
        {steps.map((label, i) => (
          <Fragment key={label}>
            {i ? <li aria-hidden className="h-0.5 w-[22px] bg-border" /> : null}
            <li
              aria-current={step === i + 1 ? "step" : undefined}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3 py-[7px]",
                step === i + 1 ? "bg-primary text-primary-fg" : "border border-border bg-surface text-text-muted",
              )}
            >
              <b className="font-num">{i + 1}</b>
              {label}
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}
