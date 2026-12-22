"use client";

import { AlertTriangle, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useBranding } from "@/hooks/use-branding";
import {
  absenceTitle,
  averageCard,
  dayLabel,
  examScore,
  renewMessage,
  stageNote,
  subscriptionLine,
  trackLine,
  whatsappWithText,
  type ParentExamRow,
  type ParentOverview,
} from "@/lib/parent";
import { monthLabel, previousMonth } from "@/lib/reports";
import { lessonLevel } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

const TONE = {
  mastered: "bg-success-soft text-success-fg",
  needs_work: "bg-warning-soft text-warning-fg",
  needs_improvement: "bg-danger-soft text-danger-fg",
} as const;

const NOTE_DAY = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });

/** Dark hero: track, child, group, and the stage journey البيزكس → الأدفانسد → الامتحان. */
export function ChildHero({ o }: { o: ParentOverview }) {
  const advanced = o.stage === "advanced";
  const group = [o.group_name, o.schedule_text, o.group_name ? "لايف" : null].filter(Boolean).join(" · ");
  return (
    <section className="ds-rise relative mt-3.5 overflow-hidden rounded-[28px] bg-deep p-5 text-on-dark">
      <div aria-hidden className="pointer-events-none absolute -left-[70px] -top-[90px] size-[220px] rounded-full bg-accent opacity-30 blur-[50px]" />
      <div className="relative text-xs text-on-dark-accent" dir="ltr" style={{ textAlign: "right" }}>{trackLine(o)}</div>
      <h1 className="relative mt-0.5 text-[22px] font-bold">{o.child.full_name}</h1>
      {group ? <div className="relative text-[13px] text-on-dark-muted"><bdi dir="rtl">{group}</bdi></div> : null}
      <div className="relative mt-4 flex items-center" aria-hidden>
        <span className={cn("flex size-[34px] items-center justify-center rounded-full border-2 border-accent text-xs font-bold", advanced && "bg-accent text-on-accent")}>
          {advanced ? "✓" : "1"}
        </span>
        <span className={cn("mx-1.5 h-1 flex-1 rounded", advanced ? "bg-accent" : "bg-on-dark-tint")} />
        <span className={cn("flex size-[34px] items-center justify-center rounded-full border-2 text-xs font-bold", advanced ? "border-accent" : "border-on-dark-line")}>2</span>
        <span className="mx-1.5 h-1 flex-1 rounded bg-on-dark-tint" />
        <span className="flex size-[34px] items-center justify-center rounded-full border-2 border-dashed border-on-dark-line font-num text-[10px] text-on-dark-accent">
          {o.average?.max ?? 800}
        </span>
      </div>
      <div className="relative mt-1.5 flex justify-between text-[11px] text-on-dark-muted">
        <span>البيزكس</span>
        <span>الأدفانسد</span>
        <span>الامتحان</span>
      </div>
      <div className="relative mt-3.5 rounded-[14px] bg-on-dark-tint px-3 py-2 text-[13px]">{stageNote(o)}</div>
    </section>
  );
}

export function AbsenceAlert({ o }: { o: ParentOverview }) {
  const a = o.last_absence;
  if (!a) return null;
  return (
    <section role="status" className="ds-rise mt-3 flex items-center gap-3 rounded-[20px] bg-danger-soft px-4 py-3.5">
      <span className="flex size-[38px] flex-none items-center justify-center rounded-xl bg-[#E5534B] text-white">
        <AlertTriangle size={18} aria-hidden />
      </span>
      <span className="flex-1 text-[13px] leading-[1.6] text-danger-fg">
        <strong>{absenceTitle(a.starts_at)}</strong>
        <br />
        {a.has_recording ? "تسجيل الحصة موجود في الدروس." : "لو فيه ظرف، كلّم الدكتورة على واتساب."}
      </span>
    </section>
  );
}

/** حضور الشهر (ring), the stage average, and the rank in the group. */
export function KpiRow({ o }: { o: ParentOverview }) {
  const pct = o.month_total ? o.month_attended / o.month_total : 0;
  const c = 2 * Math.PI * 21;
  const avg = averageCard(o);
  return (
    <section className="ds-rise mt-3 grid grid-cols-3 gap-2">
      <div className="rounded-[20px] border border-border bg-surface p-3 text-center">
        <svg viewBox="0 0 50 50" className="mx-auto size-[50px] -rotate-90" aria-hidden>
          <circle cx="25" cy="25" r="21" fill="none" strokeWidth="6" className="stroke-surface-2" />
          {o.month_attended ? (
            <circle cx="25" cy="25" r="21" fill="none" strokeWidth="6" strokeLinecap="round" className="stroke-[var(--accent)]" strokeDasharray={`${(c * pct).toFixed(1)} ${c.toFixed(1)}`} />
          ) : null}
        </svg>
        <div className="font-num text-[17px] font-bold" dir="ltr">{o.month_total ? `${o.month_attended} / ${o.month_total}` : "—"}</div>
        <div className="text-[11px] text-text-muted">حضور الشهر</div>
      </div>
      <div className="flex flex-col justify-center rounded-[20px] bg-primary-soft p-3 text-center">
        <div className="text-[11px] text-text-muted">{avg.label}</div>
        <div className="font-num text-[26px] font-bold text-accent-fg" dir="ltr">{avg.value}</div>
        <div className="text-[11px] text-text-muted">{avg.note}</div>
      </div>
      <div className="flex flex-col justify-center rounded-[20px] bg-deep p-3 text-center text-on-dark">
        <div className="text-[11px] text-on-dark-accent">الترتيب</div>
        <div className="font-num text-[26px] font-bold">{o.rank ?? "—"}</div>
        <div className="text-[11px] text-on-dark-muted">{o.rank_of ? `في الجروب من ${o.rank_of}` : "في الجروب"}</div>
      </div>
    </section>
  );
}

export function ExamRow({ e }: { e: ParentExamRow }) {
  return (
    <li className="flex items-center gap-3 border-b border-border py-3 last:border-b-0">
      <span className={cn("flex size-11 flex-none items-center justify-center rounded-[14px] font-num text-[13px] font-bold", TONE[lessonLevel(e.percentage)])} dir="ltr">
        {e.percentage}%
      </span>
      <span className="min-w-0 flex-1">
        {/* The page's direction, like the design: mixed names ("EST يونيو 2025") read right. */}
        <span className="block truncate text-sm font-medium">{e.title}</span>
        <span className="block text-xs text-text-muted">{dayLabel(e.submitted_at)}</span>
      </span>
      <strong className="font-num" dir="ltr">{examScore(e)}</strong>
    </li>
  );
}

export function LastExams({ o, limit = 3 }: { o: ParentOverview; limit?: number }) {
  return (
    <section className="ds-rise mt-3 rounded-[24px] border border-border bg-surface p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">آخر الامتحانات</h2>
        {o.exams.length > limit ? (
          <Link href="/parent/grades" className="flex items-center text-xs text-accent-fg">
            كل الدرجات <ChevronLeft size={14} aria-hidden className="rtl-flip" />
          </Link>
        ) : null}
      </div>
      {o.exams.length ? (
        <ul>{o.exams.slice(0, limit).map((e, i) => <ExamRow key={i} e={e} />)}</ul>
      ) : (
        <p className="mt-2 text-[13px] text-text-muted">لسه مفيش امتحانات اتحلّت.</p>
      )}
    </section>
  );
}

export function LessonsGrid({ o }: { o: ParentOverview }) {
  if (!o.strong.length && !o.weak.length) return null;
  const list = (items: string[]) =>
    items.length ? items.map((g) => <span key={g} dir="ltr" className="text-right">{g}</span>) : <span className="text-text-muted">—</span>;
  return (
    <section className="mt-3 grid grid-cols-2 gap-2">
      <div className="rounded-[20px] bg-success-soft p-3.5">
        <div className="text-xs font-semibold text-success-fg">شاطر في</div>
        <div className="mt-2 flex flex-col gap-1 text-[13px]">{list(o.strong)}</div>
      </div>
      <div className="rounded-[20px] bg-warning-soft p-3.5">
        <div className="text-xs font-semibold text-warning-fg">محتاج يراجع</div>
        <div className="mt-2 flex flex-col gap-1 text-[13px]">{list(o.weak)}</div>
      </div>
    </section>
  );
}

/** The newest note the teacher chose to share (visible_to_parent). */
export function TeacherNote({ o }: { o: ParentOverview }) {
  const { data: branding } = useBranding();
  const note = o.notes[0];
  if (!note) return null;
  return (
    <section className="mt-3 flex items-start gap-3 rounded-[24px] bg-primary-soft p-4">
      <div className="size-[54px] flex-none overflow-hidden rounded-full border-2 border-surface bg-accent">
        {/* eslint-disable-next-line @next/next/no-img-element -- same static portrait as login and the reports */}
        <img src="/dr-soad.png" alt={branding?.display_name ?? ""} className="mt-[3px] w-[68px] max-w-none -translate-x-[7px]" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-accent-fg">ملاحظة من الدكتورة · {NOTE_DAY.format(new Date(note.created_at))}</div>
        <p className="mt-1 whitespace-pre-line text-sm leading-[1.8]">{note.body}</p>
      </div>
    </section>
  );
}

/** "تقرير نوفمبر · الحضور والدرجات وملاحظات الدكتورة": opens the التقارير tab on last month. */
export function MonthlyReportCard() {
  const label = monthLabel(previousMonth()).split(" ")[0];
  return (
    <Link href="/parent/reports" className="ds-press mt-3 flex items-center gap-3 rounded-[20px] border border-border bg-surface px-4 py-3.5">
      <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-deep font-num text-[11px] font-bold text-on-dark">PDF</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">تقرير {label}</span>
        <span className="block text-xs text-text-muted">الحضور والدرجات وملاحظات الدكتورة</span>
      </span>
      <ChevronLeft size={18} aria-hidden className="rtl-flip text-text-muted" />
    </Link>
  );
}

export function SubscriptionCard({ o }: { o: ParentOverview }) {
  const { data: branding } = useBranding();
  const line = subscriptionLine(o.subscription_status, o.subscription_expires_at);
  const renew = whatsappWithText(branding?.whatsapp_url, renewMessage(o.child));
  return (
    <section className="mt-3 flex items-center gap-3 rounded-[20px] border border-border bg-surface px-4 py-3.5">
      <span className="flex-1">
        <span className="block text-sm font-semibold">الاشتراك</span>
        <span className={cn("block text-xs", line.ok ? "text-success-fg" : "text-danger-fg")}>{line.text}</span>
      </span>
      {renew ? (
        <a href={renew} target="_blank" rel="noreferrer" className="ds-press flex h-[38px] items-center rounded-xl bg-accent px-3.5 text-[13px] font-semibold text-on-accent">
          جدّد على واتساب
        </a>
      ) : null}
    </section>
  );
}
