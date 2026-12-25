"use client";

import Link from "next/link";
import { TrendChart } from "@/components/analytics/trend-chart";
import { KpiStrip } from "@/components/students/file-blocks";
import { Panel } from "@/components/ui/panel";
import { groupKpis, groupTrend, lastSessions, moveText, needing, untested, weakLine } from "@/lib/group-file";
import { pairBar, type ObjectPair } from "@/lib/object-palette";
import { levelFill } from "@/lib/student-file";
import { dayMonth } from "@/lib/student-profile";
import { MEDALS } from "@/lib/stickers";
import type { GroupFile, GroupFileMember } from "@/lib/types";
import { cn } from "@/lib/utils";

export function GroupKpis({ file }: { file: GroupFile }) {
  return <KpiStrip items={groupKpis(file)} />;
}

function LevelBadge({ value }: { value: number | null }) {
  return (
    <span
      dir="ltr"
      className={cn("min-w-[50px] rounded-[9px] px-2 py-0.5 text-center font-num text-sm font-bold", value == null ? "bg-surface text-text-muted" : "text-[#210A28]")}
      style={value == null ? undefined : { background: levelFill(value) }}
    >
      {value == null ? "–" : `${value}%`}
    </span>
  );
}

/** «ليدر بورد الجروب»: by points; the row opens the student's file, +10 sits beside it. */
export function Leaderboard({ file, pair, onPlus, busy }: { file: GroupFile; pair: ObjectPair; onPlus: (m: GroupFileMember) => void; busy: boolean }) {
  const max = Math.max(1, ...file.members.map((m) => m.points));
  return (
    <Panel title="ليدر بورد الجروب" aside="دوسي على أي طالب تفتحي ملفه" className="flex-[3_1_560px]">
      <ol className="flex flex-col gap-2">
        {file.members.map((m, i) => {
          const medal = MEDALS[m.rank - 1];
          return (
            <li key={m.student_id} className="ds-rise flex items-center gap-2" style={{ animationDelay: `${Math.min(i, 10) * 50}ms` }}>
              <Link
                href={`/admin/students/${m.student_id}`}
                aria-label={`افتحي ملف ${m.full_name}`}
                className="relative flex min-h-[60px] min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-[16px] bg-surface-2 px-3.5 py-1.5 hover:bg-primary-soft"
              >
                <span aria-hidden className="absolute inset-y-0 start-0 rounded-s-[16px] opacity-25 transition-[width] duration-300" style={{ width: `${Math.round((m.points / max) * 100)}%`, background: pairBar(pair) }} />
                <span
                  className="relative grid size-9 flex-none place-items-center rounded-full font-num text-base font-bold"
                  style={medal ? { background: medal.bg, color: medal.fg } : undefined}
                >
                  {m.rank}
                </span>
                <strong className="relative min-w-0 flex-1 truncate text-base font-semibold">{m.full_name}</strong>
                <span className="relative text-[13px] text-text-muted max-sm:hidden">{moveText(m.trend)}</span>
                <span className="relative max-sm:hidden"><LevelBadge value={m.average} /></span>
                <strong dir="ltr" className="relative w-[62px] text-left font-num text-lg font-bold">{m.points.toLocaleString("en-US")}</strong>
              </Link>
              <button
                type="button"
                dir="ltr"
                aria-label={`زوّدي 10 نقط لـ ${m.full_name}`}
                disabled={busy}
                onClick={() => onPlus(m)}
                className="ds-press h-12 w-[50px] flex-none rounded-[14px] border border-border bg-surface font-num text-sm font-semibold disabled:opacity-50"
              >
                +10
              </button>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

/** «محتاجين منك دلوقتي»: every student the KPI counts, with the reason; those with no exam yet on a
 *  line of their own (foundation rule 1.3.12). */
export function NeedsPanel({ file }: { file: GroupFile }) {
  const help = needing(file);
  const fresh = untested(file).length;
  return (
    <Panel title="محتاجين منك دلوقتي" className="flex-[1_1_290px] self-start">
      {help.length ? (
        <ul className="flex flex-col gap-2">
          {help.map(({ m, why }) => (
            <li key={m.student_id}>
              <Link href={`/admin/students/${m.student_id}`} className="flex min-h-12 items-center gap-3 rounded-[14px] border-s-4 border-danger-fg bg-surface-2 px-3.5 py-2 hover:bg-primary-soft">
                <strong className="min-w-0 flex-1 truncate text-[15px] font-semibold">{m.full_name}</strong>
                <span className="text-[13px] text-text-muted">{why}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : fresh ? null : (
        <p className="py-6 text-center font-hand text-lg font-semibold text-text-muted">كله ماشي تمام</p>
      )}
      {fresh ? <p className="mt-3 text-[13px] text-text-muted">{fresh === 1 ? "طالب واحد لسه من غير امتحانات" : `${fresh} طلاب لسه من غير امتحانات`}</p> : null}
    </Panel>
  );
}

export function GroupTrend({ file }: { file: GroupFile }) {
  return (
    <Panel title="الجروب من امتحان للتاني" className="flex-[3_1_560px]">
      {file.exams.length ? (
        <TrendChart stage="basics" points={groupTrend(file)} max={100} who="متوسط الجروب" refName="أعلى سكور" word="امتحان" />
      ) : (
        <p className="grid min-h-[150px] place-items-center font-hand text-lg font-semibold text-text-muted">أول امتحان يتحل هيترسم هنا</p>
      )}
    </Panel>
  );
}

/** «الحضور حصة بحصة»: how many came to each of the last 12 sessions. */
export function SessionBars({ file, pair }: { file: GroupFile; pair: ObjectPair }) {
  const n = Math.max(1, file.members.length);
  return (
    <Panel title="الحضور حصة بحصة" className="flex-[1_1_320px]">
      {file.sessions.length ? (
        <>
          <ol className="flex h-[190px] items-end gap-1.5">
            {file.sessions.map((s) => (
              <li
                key={s.session_id}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                title={`${s.title} · ${dayMonth(s.starts_at)} · حضر ${s.attended} من ${s.marked}`}
                aria-label={`${s.title} · ${dayMonth(s.starts_at)} · حضر ${s.attended} من ${s.marked}`}
              >
                <span className="font-num text-xs font-semibold">{s.attended}</span>
                <span className="w-full rounded-t-[8px]" style={{ height: `${Math.max(4, Math.round((s.attended / n) * 160))}px`, background: pair.front }} />
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[13px] text-text-muted">عدد اللي حضروا في {lastSessions(file.sessions.length)}، الأقدم على اليمين</p>
        </>
      ) : (
        <p className="py-6 text-sm text-text-muted">لسه مفيش حصص للجروب ده.</p>
      )}
    </Panel>
  );
}

/** «مين واقع في إيه»: a row per student who took an exam, a column per lesson, and the average row. */
export function LessonMatrix({ file }: { file: GroupFile }) {
  const rows = file.members.filter((m) => m.average != null);
  if (!file.lessons.length || !rows.length) {
    return (
      <Panel title="مين واقع في إيه">
        <p className="py-6 text-sm text-text-muted">الدروس بتظهر هنا أول ما الطلبة يحلّوا أسئلة متعلّمة بدرس.</p>
      </Panel>
    );
  }
  const cell = (v: number | undefined, key: string) => (
    <td key={key} className={cn("h-10 min-w-14 rounded-[10px] text-center font-num text-[13px] font-semibold", v == null ? "bg-surface-2 text-text-muted" : "text-[#210A28]")} style={v == null ? undefined : { background: levelFill(v) }}>
      {v == null ? "–" : `${v}%`}
    </td>
  );
  return (
    <Panel title="مين واقع في إيه" aside={weakLine(file)}>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <th scope="col" className="text-start text-[13px] font-normal text-text-muted">الطالب</th>
              {file.lessons.map((l) => (
                <th key={l.lesson_id} scope="col" className="max-w-24 truncate px-1 text-[13px] font-normal text-text-muted"><bdi>{l.title}</bdi></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.student_id}>
                <th scope="row" className="max-w-[150px] truncate text-start font-semibold">
                  <Link href={`/admin/students/${m.student_id}`} className="flex min-h-10 items-center hover:underline">{m.full_name}</Link>
                </th>
                {file.lessons.map((l) => cell(m.lessons[String(l.lesson_id)], `${m.student_id}-${l.lesson_id}`))}
              </tr>
            ))}
            {rows.length > 1 ? (
              <tr>
                <th scope="row" className="text-start font-bold">المتوسط</th>
                {file.lessons.map((l) => cell(l.average, `avg-${l.lesson_id}`))}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** «نتايج كل امتحان». */
export function GroupExams({ file }: { file: GroupFile }) {
  if (!file.exams.length) return null;
  const n = file.members.length;
  const list = [...file.exams].reverse();
  return (
    <Panel title="نتايج كل امتحان">
      <div className="overflow-x-auto max-sm:hidden">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
          <thead className="text-[13px] text-text-muted">
            <tr>
              {["الامتحان", "حلّوه", "المتوسط", "الأعلى", "الأقل", "تحت 50%"].map((h, i) => (
                <th key={h} scope="col" className={cn("border-b border-border p-2.5 font-medium", i ? "text-center" : "w-1/3 text-start")}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.exam_id} className="hover:bg-primary-soft">
                <th scope="row" className="border-b border-border p-2.5 text-start font-semibold">
                  <Link href={`/admin/exams/${e.exam_id}?tab=attempts`} className="flex min-h-11 items-center hover:underline"><bdi>{e.title}</bdi></Link>
                </th>
                <td className="border-b border-border p-2.5 text-center">{e.solved} من {n}</td>
                <td className="border-b border-border p-2.5 text-center"><LevelBadge value={e.mean} /></td>
                <td className="border-b border-border p-2.5 text-center">{e.top_name} <span className="font-num">{e.top}%</span></td>
                <td className="border-b border-border p-2.5 text-center">{e.low_name} <span className="font-num">{e.low}%</span></td>
                <td className={cn("border-b border-border p-2.5 text-center font-num font-semibold", e.below_half ? "text-danger-fg" : "text-text-muted")}>{e.below_half}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-2 sm:hidden">
        {list.map((e) => (
          <li key={e.exam_id}>
            <Link href={`/admin/exams/${e.exam_id}?tab=attempts`} className="flex min-h-14 items-center gap-3 rounded-[16px] bg-surface-2 px-3.5 py-2.5">
              <span className="flex min-w-0 flex-1 flex-col">
                <strong className="truncate text-[15px]"><bdi>{e.title}</bdi></strong>
                <span className="text-[13px] text-text-muted">
                  حلّوه {e.solved} من {n} · تحت 50%: {e.below_half}
                </span>
              </span>
              <LevelBadge value={e.mean} />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
