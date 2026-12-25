"use client";

import Image from "next/image";
import Link from "next/link";
import { TrendChart } from "@/components/analytics/trend-chart";
import { Panel } from "@/components/ui/panel";
import { STAGE_LABEL } from "@/lib/courses";
import { stickerLook } from "@/lib/stickers";
import {
  ATTENDANCE_LETTER,
  activityRows,
  againstGroup,
  answerSplit,
  closedText,
  fileKpis,
  levelFill,
  type FileKpi,
} from "@/lib/student-file";
import { dayMonth } from "@/lib/student-profile";
import type { ObjectPair } from "@/lib/object-palette";
import type { StudentFile, StudentOverview } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE_INK: Record<FileKpi["tone"], string> = { muted: "text-text-muted", good: "text-success-fg", bad: "text-danger-fg" };

/** Six numbers under a file's hero, one ruled strip (design v2 Main `student` / `group`). */
export function KpiStrip({ items }: { items: FileKpi[] }) {
  return (
    <dl className="ds-rise grid grid-cols-2 gap-px overflow-hidden rounded-[24px] border border-border bg-border sm:grid-cols-3 xl:grid-cols-6">
      {items.map((k) => (
        <div key={k.name} className="flex min-w-0 flex-col gap-0.5 bg-surface px-5 py-4">
          <dt className="text-[13px] text-text-muted">{k.name}</dt>
          <dd className="m-0 font-num text-[32px] font-bold leading-tight" dir="ltr">
            <span className="block text-end">{k.value}</span>
          </dd>
          <dd className={cn("m-0 truncate text-[13px]", TONE_INK[k.tone])}>
            <bdi>{k.note}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function FileKpis({ data, file }: { data: StudentOverview; file: StudentFile }) {
  return <KpiStrip items={fileKpis(data, file)} />;
}

export function ScoreAgainstGroup({ file }: { file: StudentFile }) {
  return (
    <Panel title="السكور قصاد الجروب" className="flex-[3_1_560px]">
      {file.trend.length ? (
        <TrendChart stage="basics" points={file.trend} max={100} who="الطالب" />
      ) : (
        <p className="grid min-h-[150px] place-items-center font-hand text-lg font-semibold text-text-muted">أول امتحان يتحل هيترسم هنا</p>
      )}
    </Panel>
  );
}

/** «كل الإجابات»: one bar split three ways, the counts, and how many wrong questions got closed. */
export function AnswersSplit({ file }: { file: StudentFile }) {
  const parts = answerSplit(file);
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <Panel title="كل الإجابات" className="flex flex-[1_1_290px] flex-col">
      <div className="flex h-[54px] gap-1" role="img" aria-label={parts.map((p) => `${p.name} ${p.value}`).join("، ")}>
        {total ? (
          parts.filter((p) => p.value).map((p) => <span key={p.name} className="rounded-xl" style={{ flex: p.value, background: p.color }} />)
        ) : (
          <span className="flex-1 rounded-xl bg-surface-2" />
        )}
      </div>
      <ul className="mt-4 flex flex-col gap-3">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-2.5 text-[15px]">
            <span aria-hidden className="size-3.5 rounded-[5px]" style={{ background: p.color }} />
            <span className="flex-1">{p.name}</span>
            <strong className="font-num">{p.value}</strong>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-border pt-3.5 text-sm leading-relaxed">{closedText(file)}</p>
    </Panel>
  );
}

/** «كل النتايج»: every listed try, newest first; a table on wide screens, cards on phones. */
export function ResultsTable({ exams }: { exams: StudentOverview["exams"] }) {
  if (!exams.length) {
    return (
      <Panel title="كل النتايج">
        <p className="py-6 text-center font-hand text-lg font-semibold text-text-muted">لسه محلّش أي امتحان</p>
      </Panel>
    );
  }
  const minutes = (e: StudentOverview["exams"][number]) =>
    e.minutes == null ? "–" : e.duration_minutes ? `${e.minutes} من ${e.duration_minutes} دقيقة` : `${e.minutes} دقيقة`;
  return (
    <Panel title="كل النتايج">
      <div className="overflow-x-auto max-sm:hidden">
        <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
          <thead className="text-[13px] text-text-muted">
            <tr>
              {["الامتحان", "التاريخ", "السكور", "صح", "غلط", "فاضي", "الوقت", "قصاد الجروب"].map((h, i) => (
                <th key={h} scope="col" className={cn("border-b border-border p-2.5 font-medium", i ? "text-center" : "w-1/4 text-start")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {exams.map((e) => {
              const vs = againstGroup(e.percentage, e.group_avg);
              return (
                <tr key={e.attempt_id} className="transition-colors hover:bg-primary-soft">
                  <th scope="row" className="border-b border-border p-2.5 text-start font-semibold">
                    <Link href={`/admin/attempts/${e.attempt_id}/report`} className="flex min-h-11 items-center hover:underline">
                      <bdi>{e.exam_title}</bdi>
                    </Link>
                  </th>
                  <td className="border-b border-border p-2.5 text-center text-text-muted">{e.submitted_at ? dayMonth(e.submitted_at) : "–"}</td>
                  <td className="border-b border-border p-2.5 text-center">
                    <span dir="ltr" className="inline-block min-w-14 rounded-[9px] px-2 py-0.5 font-num font-bold text-[#210A28]" style={{ background: levelFill(e.percentage) }}>
                      {e.scaled != null ? e.scaled : `${e.percentage}%`}
                    </span>
                  </td>
                  <td className="border-b border-border p-2.5 text-center font-num">{e.correct}</td>
                  <td className="border-b border-border p-2.5 text-center font-num">{e.wrong}</td>
                  <td className="border-b border-border p-2.5 text-center font-num">{e.skipped}</td>
                  <td className="border-b border-border p-2.5 text-center text-text-muted">{minutes(e)}</td>
                  <td className={cn("border-b border-border p-2.5 text-center font-semibold", vs ? (vs.up ? "text-success-fg" : "text-danger-fg") : "text-text-muted")}>
                    {vs?.text ?? "–"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-2 sm:hidden">
        {exams.map((e) => {
          const vs = againstGroup(e.percentage, e.group_avg);
          return (
            <li key={e.attempt_id}>
              <Link href={`/admin/attempts/${e.attempt_id}/report`} className="flex min-h-14 items-center gap-3 rounded-[16px] bg-surface-2 px-3.5 py-2.5">
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate text-[15px]"><bdi>{e.exam_title}</bdi></strong>
                  <span className="text-[13px] text-text-muted">
                    {e.submitted_at ? dayMonth(e.submitted_at) : ""} · صح {e.correct} · غلط {e.wrong}
                    {vs ? <> · <span className={vs.up ? "text-success-fg" : "text-danger-fg"}>{vs.text}</span></> : null}
                  </span>
                </span>
                <span dir="ltr" className="rounded-[9px] px-2 py-0.5 font-num font-bold text-[#210A28]" style={{ background: levelFill(e.percentage) }}>
                  {e.scaled != null ? e.scaled : `${e.percentage}%`}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** «المستوى في كل درس»: a row per lesson, easy / medium / hard. */
export function LessonLevels({ file }: { file: StudentFile }) {
  const legend = (
    <span className="flex flex-wrap gap-3.5 text-[13px] text-text-muted">
      {[["80% وأكتر", 90], ["من 50%", 60], ["أقل من 50%", 10]].map(([label, v]) => (
        <span key={label} className="flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-[4px]" style={{ background: levelFill(v as number) }} />
          {label}
        </span>
      ))}
    </span>
  );
  return (
    <Panel title="المستوى في كل درس" aside={legend} className="flex-[1_1_420px]">
      {file.lessons.length ? (
        <table className="w-full border-separate border-spacing-1.5 text-[13px]">
          <thead>
            <tr>
              <td />
              {["سهل", "متوسط", "صعب"].map((h) => (
                <th key={h} scope="col" className="font-normal text-text-muted">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {file.lessons.map((l) => (
              <tr key={l.lesson_id}>
                <th scope="row" className="max-w-[140px] truncate text-start text-sm font-semibold">
                  <bdi>{l.title}</bdi>
                </th>
                {[l.easy, l.medium, l.hard].map((v, i) => (
                  <td
                    key={i}
                    className={cn("h-[42px] rounded-[11px] text-center font-num text-sm font-semibold", v == null ? "bg-surface-2 text-text-muted" : "text-[#210A28]")}
                    style={v == null ? undefined : { background: levelFill(v) }}
                  >
                    {v == null ? "–" : `${v}%`}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="py-6 text-center text-sm text-text-muted">الدروس بتظهر هنا أول ما يحل أسئلة متعلّمة بدرس</p>
      )}
    </Panel>
  );
}

const ACTIVITY_OPACITY = [1, 0.4, 0.7, 1] as const;

/** «المذاكرة في 8 أسابيع»: the group's colour, stronger on busier days. */
export function Activity({ file, pair, today }: { file: StudentFile; pair: ObjectPair; today: string }) {
  const rows = activityRows(file.days, today);
  return (
    <Panel title="المذاكرة في 8 أسابيع">
      <div className="grid grid-cols-[58px_repeat(8,minmax(0,1fr))] items-center gap-[5px] text-xs text-text-muted">
        {rows.map((r) => (
          <div key={r.name} className="contents">
            <span className="whitespace-nowrap">{r.name}</span>
            {r.cells.map((c) => (
              <span
                key={c.key}
                title={c.label}
                aria-label={c.label}
                role="img"
                className={cn("h-[22px] rounded-[7px] transition-transform hover:scale-110", c.future && "opacity-40")}
                style={{ background: c.level ? pair.front : "var(--surface-2)", opacity: c.future ? 0.4 : ACTIVITY_OPACITY[c.level] }}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-text-muted">الأسبوع الأقدم على اليمين. كل ما اللون يزيد، يبقى حل أسئلة أكتر</p>
    </Panel>
  );
}

/** «الحضور»: the last 12 sessions as letters. */
export function AttendanceStrip({ data }: { data: StudentOverview }) {
  const att = data.attendance;
  const last = att.recent.slice(-12);
  return (
    <Panel
      title="الحضور"
      aside={
        <span className="flex items-baseline gap-1.5">
          {/* Foundation rule 1.3.10: say which sessions the number covers. */}
          <span className="text-xs text-text-muted">{att.by_stage.length > 1 ? "كل المراحل" : att.by_stage[0] ? STAGE_LABEL[att.by_stage[0].stage] : ""}</span>
          <strong className="font-num text-2xl">{att.total ? `${att.rate}%` : "–"}</strong>
        </span>
      }
      className="flex-1"
    >
      {att.by_stage.length > 1 ? (
        <p className="mb-3 flex flex-wrap gap-1.5 text-xs">
          {att.by_stage.map((s) => (
            <span key={s.stage} className="rounded-full bg-surface-2 px-2.5 py-1">
              {STAGE_LABEL[s.stage]} <span className="font-num font-semibold">{s.total ? `${s.rate}%` : "–"}</span>
              {s.total ? <span className="text-text-muted"> · {s.total} حصة</span> : null}
            </span>
          ))}
        </p>
      ) : null}
      {last.length ? (
        <>
          <ul className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
            {last.map((s) => {
              const look = ATTENDANCE_LETTER[s.status];
              return (
                <li
                  key={s.session_id}
                  role="img"
                  aria-label={`${s.title} · ${dayMonth(s.starts_at)} · ${look.label}`}
                  title={`${s.title} · ${dayMonth(s.starts_at)} · ${look.label}`}
                  className="grid h-10 place-items-center rounded-[10px] text-sm font-bold text-[#210A28]"
                  style={{ background: look.color }}
                >
                  {look.letter}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[13px] text-text-muted">آخر {last.length} حصة: ح حضر، م متأخر، غ غاب{last.some((s) => s.status === "excused") ? "، ع معتذر" : ""}</p>
        </>
      ) : (
        <p className="py-4 text-sm text-text-muted">لسه مفيش حصص متسجّلة للطالب ده.</p>
      )}
    </Panel>
  );
}

/** «النقط والستيكرات»: −10 / +10 (the group's points, set by hand), what's next, the five stickers. */
export function PointsBlock({ data, file, onStep, busy }: { data: StudentOverview; file: StudentFile; onStep: (delta: number) => void; busy: boolean }) {
  const points = data.points;
  if (!points) {
    return (
      <Panel title="النقط والستيكرات">
        <p className="text-sm text-text-muted">النقط بتتحسب جوه الجروب. ضيفيه لجروب الأول.</p>
      </Panel>
    );
  }
  const next = file.next_sticker;
  return (
    <section aria-label="النقط والستيكرات" className="flex flex-wrap items-center gap-[26px] rounded-[24px] border border-border bg-surface p-[18px] shadow-[var(--shadow-1)] sm:p-[22px]">
      <div className="flex-[1_1_260px]">
        <h2 className="font-display text-2xl font-normal">النقط والستيكرات</h2>
        <div className="mt-3 flex items-center gap-3.5">
          <button type="button" aria-label="نقّصي 10 نقط" dir="ltr" disabled={busy || points.points < 10} onClick={() => onStep(-10)} className="ds-press h-[50px] w-[54px] rounded-[15px] border border-border bg-surface-2 font-num font-semibold disabled:opacity-50">
            −10
          </button>
          <strong aria-live="polite" className="font-num text-[40px] font-bold">{points.points.toLocaleString("en-US")}</strong>
          <button type="button" aria-label="زوّدي 10 نقط" dir="ltr" disabled={busy} onClick={() => onStep(10)} className="ds-press h-[50px] w-[54px] rounded-[15px] border border-border bg-surface-2 font-num font-semibold disabled:opacity-50">
            +10
          </button>
        </div>
        <p className="mt-2 text-sm text-text-muted">{next ? `فاضل ${next.points_needed.toLocaleString("en-US")} نقطة على «${next.name}»` : "كل الستيكرات اتفتحت"}</p>
      </div>
      <ul className="flex flex-[3_1_480px] flex-wrap justify-between gap-2.5">
        {file.stickers.map((s, i) => {
          const look = stickerLook(i);
          return (
            <li key={s.name} className={cn("flex w-[92px] flex-col items-center gap-1.5 text-center text-[13px]", !s.unlocked && "text-text-muted")} aria-label={s.unlocked ? `${s.name}: اتفتح` : `${s.name}: محتاج ${s.threshold} نقطة`}>
              <span className={cn("relative size-[76px] overflow-hidden rounded-full border-4 border-surface shadow-[var(--shadow-1)]", !s.unlocked && "opacity-45 grayscale")} style={{ background: look.bg, transform: `rotate(${look.rotate})` }}>
                <Image src="/dr-soad.png" alt="" width={92} height={119} className="-ml-[8px] mt-1 w-[92px] max-w-none" />
              </span>
              <span className="font-semibold">{s.name}</span>
              <span dir="ltr" className="font-num text-xs text-text-muted">{s.threshold.toLocaleString("en-US")}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
