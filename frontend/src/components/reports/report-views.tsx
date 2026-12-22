"use client";

import { MessageCircle } from "lucide-react";
import { formatCairo } from "@/lib/cairo-time";
import {
  CELL_LABEL,
  dayMonth,
  STATUS_LABEL,
  type CellStatus,
  type ExamResults,
  type GroupAttendance,
  type GroupPerformance,
  type Subscriptions,
} from "@/lib/reports";
import { lessonLevel, STATUS_COLORS } from "@/lib/thresholds";
import { cn } from "@/lib/utils";
import { renewalReminder, waLink } from "@/lib/whatsapp";

const card = "rounded-[26px] border border-border bg-surface p-[22px]";
const CHIP = {
  excellent: "bg-success-soft text-success-fg",
  follow_up: "bg-warning-soft text-warning-fg",
  weak: "bg-danger-soft text-danger-fg",
  none: "bg-surface-2 text-text-muted",
} as const;
// Same colours as the live roster and the student's «حضوري» donut.
const CELL_COLOR: Record<Exclude<CellStatus, null>, string> = { present: "#2FB572", late: "#E9A23B", absent: "#E5534B", excused: "#6B7BD6" };
const tone = (p: number) => STATUS_COLORS[lessonLevel(p)];

function Empty({ text }: { text: string }) {
  return <p className={cn(card, "mt-4 text-sm text-text-muted")}>{text}</p>;
}

/** أداء الجروب: the group's average per quiz, its weakest lessons, and the students table. */
export function PerformanceView({ data }: { data: GroupPerformance }) {
  const advanced = data.group.stage === "advanced";
  const weakest = data.weak_lessons[0];
  return (
    <section className="ds-rise mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className={cn(card, "lg:col-span-7")}>
        <h2 className="text-[17px] font-semibold">{advanced ? "متوسط الجروب في كل موك" : "متوسط الجروب في كل كويز"}</h2>
        {data.quizzes.length ? (
          <>
            <div className="mt-4 flex h-[200px] items-end gap-3 border-b border-border" role="list">
              {data.quizzes.map((q) => (
                <div key={q.exam_id} role="listitem" title={`${q.title}: ${q.average}% · ${q.students} طلبة`} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="font-num text-xs font-bold" style={{ color: tone(q.average).text }}>{q.average}%</span>
                  <div className="w-full max-w-12 rounded-t-xl rounded-b-[4px]" style={{ height: `${Math.max(q.average, 2)}%`, background: tone(q.average).solid }} />
                </div>
              ))}
            </div>
            <div className="mt-1.5 flex gap-3">
              {data.quizzes.map((q) => (
                <span key={q.exam_id} title={q.title} className="flex-1 truncate text-center text-[11px] text-text-muted">{q.title}</span>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm text-text-muted">مفيش امتحانات اتحلّت الشهر ده.</p>
        )}
      </div>

      <div className="rounded-[26px] bg-deep p-[22px] text-on-dark lg:col-span-5">
        <h2 className="text-[17px] font-semibold">أضعف الدروس في الجروب</h2>
        {data.weak_lessons.length ? (
          <div className="mt-4 flex flex-col gap-3">
            {data.weak_lessons.map((w) => (
              <div key={w.title}>
                <div className="flex justify-between gap-2 text-[13px]">
                  <span dir="ltr" className="truncate">{w.title}</span>
                  <strong className="font-num">{w.percentage}%</strong>
                </div>
                <div className="mt-1.5 h-2 rounded-lg bg-on-dark-tint">
                  <div className="h-2 rounded-lg" style={{ width: `${w.percentage}%`, background: tone(w.percentage).solid }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-on-dark-muted">لسه مفيش إجابات كفاية.</p>
        )}
        {weakest && weakest.percentage < 80 ? (
          <p className="mt-4 text-xs leading-[1.7] text-on-dark-accent">
            اقتراح: حصة مراجعة على <bdi dir="ltr">{weakest.title}</bdi> قبل كويز الأسبوع الجاي
          </p>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-[26px] border border-border bg-surface px-3 py-2.5 lg:col-span-12">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-right text-xs text-text-muted">
              <th className="w-10 p-2.5 font-normal">#</th>
              <th className="p-2.5 font-normal">الطالب</th>
              <th className="p-2.5 font-normal">المتوسط</th>
              <th className="p-2.5 font-normal">الحضور</th>
              <th className="p-2.5 font-normal">النقط</th>
              <th className="p-2.5 font-normal">الحالة</th>
            </tr>
          </thead>
          <tbody>
            {data.students.map((s, i) => (
              <tr key={s.student_id} className="border-t border-border">
                <td className="p-2.5 font-num text-text-muted">{i + 1}</td>
                <td className="p-2.5">{s.full_name}</td>
                <td className="p-2.5 font-num font-bold">{s.average === null ? "—" : `${s.average}%`}</td>
                <td className="p-2.5 font-num">{s.attendance === null ? "—" : `${s.attendance}%`}</td>
                <td className="p-2.5 font-num">{s.points.toLocaleString("en-US")}</td>
                <td className="p-2.5"><span className={cn("rounded-full px-2.5 py-1 text-xs", CHIP[s.status])}>{STATUS_LABEL[s.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.students.length === 0 ? <p className="p-2.5 text-sm text-text-muted">مفيش طلبة في الجروب.</p> : null}
      </div>
    </section>
  );
}

/** الحضور والغياب: every student in every session of the month. */
export function AttendanceView({ data }: { data: GroupAttendance }) {
  if (!data.sessions.length) return <Empty text="مفيش حصص للجروب ده في الشهر ده." />;
  const columns = `140px repeat(${data.sessions.length}, 34px) 60px`;
  return (
    <section className={cn(card, "ds-rise mt-4 overflow-x-auto")}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="text-[17px] font-semibold">الحضور · {data.sessions.length} حصص</h2>
        {data.average !== null ? <span className="rounded-full bg-success-soft px-3 py-1 text-[13px] text-success-fg">متوسط الحضور {data.average}%</span> : null}
      </div>
      <div className="mt-3.5 grid items-center gap-1.5" style={{ gridTemplateColumns: columns, minWidth: 140 + data.sessions.length * 40 + 66 }}>
        <span />
        {data.sessions.map((s) => (
          <span key={s.id} title={s.title} className="text-center font-num text-[11px] text-text-muted">{dayMonth(s.starts_at)}</span>
        ))}
        <span className="text-center text-[11px] text-text-muted">النسبة</span>
        {data.rows.map((r) => (
          <div key={r.student_id} className="contents">
            <span className="truncate text-[13px]">{r.full_name}</span>
            {r.cells.map((c, i) => (
              <span
                key={i}
                title={`${data.sessions[i]?.title ?? ""} · ${c ? CELL_LABEL[c] : "مفيش تسجيل"}`}
                aria-label={c ? CELL_LABEL[c] : "مفيش تسجيل"}
                className={cn("h-7 w-[34px] rounded-lg", c ? "" : "border border-dashed border-border")}
                style={c ? { background: CELL_COLOR[c] } : undefined}
              />
            ))}
            <strong className="text-center font-num text-[13px]" style={r.rate !== null ? { color: tone(r.rate).text } : undefined}>
              {r.rate === null ? "—" : `${r.rate}%`}
            </strong>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-3 text-xs text-text-muted">
        {(Object.keys(CELL_COLOR) as (keyof typeof CELL_COLOR)[]).map((k) => (
          <span key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: CELL_COLOR[k] }} />{CELL_LABEL[k]}</span>
        ))}
      </div>
    </section>
  );
}

/** نتايج امتحان: everyone in one exam, best attempt each; group members who didn't take it last. */
export function ExamView({ data }: { data: ExamResults }) {
  const mock = data.kind === "mock";
  return (
    <section className={cn(card, "ds-rise mt-4 overflow-x-auto")}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="text-[17px] font-semibold" dir="auto">{data.title}</h2>
        <span className="text-[13px] text-text-muted">
          حلّه {data.taken}{data.average !== null ? ` · المتوسط ${data.average}%` : ""}
        </span>
      </div>
      <table className="mt-3 w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-right text-xs text-text-muted">
            <th className="w-10 p-2.5 font-normal">#</th>
            <th className="p-2.5 font-normal">الطالب</th>
            <th className="p-2.5 font-normal">الدرجة</th>
            <th className="p-2.5 font-normal">النسبة</th>
            {mock ? <th className="p-2.5 font-normal">من 800</th> : null}
            <th className="p-2.5 font-normal">اتحل</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.student_id} className="border-t border-border">
              <td className="p-2.5 font-num text-text-muted">{r.rank ?? "—"}</td>
              <td className="p-2.5">{r.full_name}</td>
              <td className="p-2.5 font-num" dir="ltr" style={{ textAlign: "right" }}>{r.score_points === null ? "—" : `${r.score_points} / ${r.total_points}`}</td>
              <td className="p-2.5">
                {r.percentage === null ? (
                  <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-text-muted">ما حلّش</span>
                ) : (
                  <strong className="font-num" style={{ color: tone(r.percentage).text }}>{r.percentage}%</strong>
                )}
              </td>
              {mock ? <td className="p-2.5 font-num font-bold">{r.scaled ?? "—"}</td> : null}
              <td className="p-2.5 text-xs text-text-muted">{r.submitted_at ? formatCairo(r.submitted_at) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.rows.length === 0 ? <p className="p-2.5 text-sm text-text-muted">لسه محدش حل الامتحان ده.</p> : null}
    </section>
  );
}

const DAY = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });

/** الاشتراكات: who ends this month, with a ready renewal reminder on WhatsApp. */
export function SubscriptionsView({ data, brand }: { data: Subscriptions; brand: string }) {
  if (!data.rows.length) return <Empty text="مفيش اشتراكات بتخلص في الشهر ده." />;
  return (
    <section className={cn(card, "ds-rise mt-4 overflow-x-auto")}>
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-right text-xs text-text-muted">
            <th className="p-2.5 font-normal">الطالب</th>
            <th className="p-2.5 font-normal">الجروب</th>
            <th className="p-2.5 font-normal">بيخلص</th>
            <th className="p-2.5 font-normal">الحالة</th>
            <th className="p-2.5 font-normal"><span className="sr-only">واتساب</span></th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => {
            const ended = r.status === "expired"; // the server's effective status already counts the date
            const ends = r.expires_at ? `يوم ${DAY.format(new Date(r.expires_at))}` : "";
            const href = waLink(r.guardian_phone || r.phone, renewalReminder({ name: r.full_name, ends, ended, brand }));
            return (
              <tr key={r.student_id} className="border-t border-border">
                <td className="p-2.5">{r.full_name}</td>
                <td className="p-2.5 text-text-muted"><bdi dir="rtl">{r.group_name ?? "—"}</bdi></td>
                <td className="p-2.5">{r.expires_at ? DAY.format(new Date(r.expires_at)) : "—"}</td>
                <td className="p-2.5">
                  <span className={cn("rounded-full px-2.5 py-1 text-xs", r.status === "active" ? "bg-warning-soft text-warning-fg" : "bg-danger-soft text-danger-fg")}>
                    {r.status === "active" ? "قرّب يخلص" : r.status === "expired" ? "خلص" : "موقوف"}
                  </span>
                </td>
                <td className="p-2.5 text-left">
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer" aria-label={`واتساب ${r.full_name}`} title="تذكير بالتجديد على واتساب" className="ds-press inline-flex size-[34px] items-center justify-center rounded-[10px] bg-[#128C4B] text-white">
                      <MessageCircle size={16} aria-hidden />
                    </a>
                  ) : (
                    <span className="text-xs text-text-subtle">مفيش رقم</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
