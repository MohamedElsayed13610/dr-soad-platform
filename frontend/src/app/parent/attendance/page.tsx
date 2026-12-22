"use client";

import { AbsenceAlert, KpiRow } from "@/components/parent/parent-cards";
import { useChild } from "@/components/parent/parent-shell";
import { SESSION_STATUS, type ParentSessionRow } from "@/lib/parent";
import { cn } from "@/lib/utils";

const WHEN = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", weekday: "long", day: "numeric", month: "long" });
const CHIP: Record<ParentSessionRow["status"], string> = {
  present: "bg-success-soft text-success-fg",
  late: "bg-warning-soft text-warning-fg",
  absent: "bg-danger-soft text-danger-fg",
  excused: "bg-info-soft text-info-fg",
};

/** بوابة ولي الأمر · الحضور: this month and the last 30 sessions (automatic attendance, SPEC §10). */
export default function ParentAttendancePage() {
  const o = useChild();
  return (
    <>
      <h1 className="mt-4 text-[20px] font-bold">حضور {o.child.full_name.trim().split(/\s+/)[0]}</h1>
      <AbsenceAlert o={o} />
      <KpiRow o={o} />
      <section className="mt-3 rounded-[24px] border border-border bg-surface p-4">
        <h2 className="text-[15px] font-semibold">الحصص</h2>
        {o.sessions.length ? (
          <ul>
            {o.sessions.map((s, i) => (
              <li key={i} className="flex items-center gap-3 border-b border-border py-3 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{s.title}</span>
                  <span className="block text-xs text-text-muted">{WHEN.format(new Date(s.starts_at)).replace("،", "")}</span>
                </span>
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", CHIP[s.status])}>{SESSION_STATUS[s.status]}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[13px] text-text-muted">لسه مفيش حصص.</p>
        )}
        <p className="mt-3 text-[11px] leading-[1.6] text-text-muted">الحضور بيتسجّل لوحده لما يدخل الحصة من المنصة، وبعد ربع ساعة بيتحسب متأخر.</p>
      </section>
    </>
  );
}
