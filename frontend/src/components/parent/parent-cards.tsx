"use client";

import { useBranding } from "@/hooks/use-branding";
import {
  EXAM_FILL,
  absenceAlert,
  dayLabel,
  examScore,
  folderBackground,
  folderPair,
  parentStats,
  renewMessage,
  stageSteps,
  subscriptionLine,
  whatsappWithText,
  type ParentExamRow,
  type ParentOverview,
} from "@/lib/parent";
import { lessonLevel } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

// Design v2 Parent (Phase R4): white cards with a soft line, 22px corners.
const CARD = "rounded-[22px] border border-border bg-surface p-[18px]";
const TONE = {
  mastered: "bg-success-soft text-success-fg",
  needs_work: "bg-warning-soft text-warning-fg",
  needs_improvement: "bg-danger-soft text-danger-fg",
} as const;

/** The child's folder: the code on the tab, the name, the group, the stage bars. */
export function ChildFolder({ o }: { o: ParentOverview }) {
  const glow = folderPair(o).deep;
  return (
    <div key={o.child.id} className="ds-rise">
      <div className="inline-block rounded-t-[14px] px-5 py-2 font-num text-[13px] font-semibold text-white" style={{ background: glow }} dir="ltr">
        {o.child.student_code}
      </div>
      <section aria-label={o.child.full_name} className="rounded-[24px] rounded-ss-none p-5 text-white" style={{ background: folderBackground(o) }}>
        <h1 className="text-[30px] font-bold leading-[1.25]">{o.child.full_name}</h1>
        <p className="mb-4 mt-0.5 text-[15px]"><bdi dir="rtl">{o.group_name ?? "لسه مش في جروب"}</bdi></p>
        <ol className="flex gap-1.5">
          {stageSteps(o.stage, o.basics_complete).map((t) => (
            <li key={t.n} className="flex-1 text-center text-[13px] font-semibold">
              <span className={cn("mb-1.5 block h-2 rounded", t.on ? "bg-white" : "bg-white/30")} />
              {t.n}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/** «غاب 3 حصص الشهر ده» · «آخر غياب: الثلاثاء 15 ديسمبر». */
export function AbsenceCard({ o }: { o: ParentOverview }) {
  const alert = absenceAlert(o);
  if (!alert) return null;
  return (
    <div role="status" className="rounded-[20px] border-2 border-danger-fg bg-danger-soft px-4 py-3.5 text-danger-fg">
      <strong className="block text-base">{alert.title}</strong>
      {alert.body ? <span className="text-sm">{alert.body}</span> : null}
    </div>
  );
}

/** حضور الشهر · المتوسط · الترتيب. */
export function ParentStats({ o }: { o: ParentOverview }) {
  return (
    <dl className="grid grid-cols-3 gap-2.5">
      {parentStats(o, lessonLevel).map((t) => (
        <div key={t.n} className="rounded-[22px] border border-border bg-surface px-3 py-3.5 text-center">
          <dt className="text-[13px] text-text-muted">{t.n}</dt>
          <dd className="my-0.5 font-num text-[26px] font-bold" dir="ltr">{t.v}</dd>
          <dd className="text-xs text-text-muted">{t.d}</dd>
        </div>
      ))}
    </dl>
  );
}

function ScorePill({ pct }: { pct: number }) {
  return (
    <span dir="ltr" className="min-w-[54px] flex-none rounded-[10px] px-2 py-[5px] text-center font-num text-sm font-bold text-[#210A28]" style={{ background: EXAM_FILL[lessonLevel(pct)] }}>
      {pct}%
    </span>
  );
}

/** آخر الامتحانات: the name, the day, the score pill. */
export function LastExams({ o, limit = 3 }: { o: ParentOverview; limit?: number }) {
  return (
    <section className={CARD}>
      <h2 className="mb-2.5 text-[20px] font-bold">آخر الامتحانات</h2>
      {o.exams.length ? (
        <ul>
          {o.exams.slice(0, limit).map((e, i) => (
            <li key={i} className="flex items-center gap-3 border-t border-border py-2.5">
              <span className="min-w-0 flex-1">
                {/* The page's direction, as in P6: mixed names ("EST يونيو 2025") read right. */}
                <span className="block truncate text-[15px] font-semibold">{e.title}</span>
                <span className="block text-[13px] text-text-muted">{dayLabel(e.submitted_at)}</span>
              </span>
              <ScorePill pct={e.percentage} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">لسه ما امتحنش.</p>
      )}
    </section>
  );
}

/** A row of the الدرجات tab: the pill, the name and day, the score (mocks scaled, quizzes points). */
export function ExamRow({ e }: { e: ParentExamRow }) {
  return (
    <li className="flex items-center gap-3 border-t border-border py-2.5">
      <ScorePill pct={e.percentage} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{e.title}</span>
        <span className="block text-xs text-text-muted">{dayLabel(e.submitted_at)}</span>
      </span>
      <strong className="font-num" dir="ltr">{examScore(e)}</strong>
    </li>
  );
}

/** شاطر في · محتاج يراجع. */
export function LessonsGrid({ o }: { o: ParentOverview }) {
  if (!o.strong.length && !o.weak.length) return null;
  const list = (items: string[]) =>
    items.length ? items.map((g) => <div key={g} dir="ltr" className="text-right text-[15px]">{g}</div>) : <div className="text-[15px]">—</div>;
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <section className={cn(CARD, "border-success-fg", TONE.mastered)}>
        <h2 className="mb-2 text-[15px] font-bold">شاطر في</h2>
        {list(o.strong)}
      </section>
      <section className={cn(CARD, "border-warning-fg", TONE.needs_work)}>
        <h2 className="mb-2 text-[15px] font-bold">محتاج يراجع</h2>
        {list(o.weak)}
      </section>
    </div>
  );
}

/** The newest note the teacher chose to share (visible_to_parent). */
export function TeacherNote({ o }: { o: ParentOverview }) {
  const note = o.notes[0];
  if (!note) return null;
  return (
    <section className={cn(CARD, "bg-paper text-paper-ink")}>
      <h2 className="mb-1.5 text-sm font-semibold text-text-muted">ملاحظة من د. سعاد</h2>
      <p className="whitespace-pre-line text-[17px] font-semibold leading-[1.8]">{note.body}</p>
    </section>
  );
}

/** الاشتراك + «جدّد على واتساب» (the academy's WhatsApp, a ready message; sent by the parent). */
export function SubscriptionCard({ o }: { o: ParentOverview }) {
  const { data: branding } = useBranding();
  const line = subscriptionLine(o.subscription_status, o.subscription_expires_at);
  const renew = whatsappWithText(branding?.whatsapp_url, renewMessage(o.child));
  return (
    <section className={cn(CARD, "flex flex-wrap items-center justify-between gap-2.5")}>
      <div>
        <h2 className="text-sm font-semibold text-text-muted">الاشتراك</h2>
        <div className={cn("text-base font-semibold", !line.ok && "text-danger-fg")}>{line.text}</div>
      </div>
      {renew ? (
        <a href={renew} target="_blank" rel="noreferrer" className="ds-press grid min-h-[46px] place-items-center rounded-[14px] bg-text px-4 text-[15px] font-semibold text-bg">
          جدّد على واتساب
        </a>
      ) : null}
    </section>
  );
}
