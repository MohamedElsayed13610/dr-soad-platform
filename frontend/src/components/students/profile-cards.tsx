"use client";

import { Eye, EyeOff, Plus, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCourses } from "@/hooks/use-courses";
import { useNoteActions } from "@/hooks/use-parent-admin";
import { useEnrollStudent, useRemoveEnrollment } from "@/hooks/use-students";
import type { CourseStage } from "@/lib/courses";
import { scoreTone } from "@/lib/stickers";
import {
  ATTENDANCE_LOOK,
  STAGE_NAME,
  TONE_COLOR,
  dayMonth,
  examKind,
  minutesText,
  rankText,
  scoreBars,
} from "@/lib/student-profile";
import type { StudentOverview } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE_CHIP = {
  success: "bg-success-soft text-success-fg",
  warning: "bg-warning-soft text-warning-fg",
  danger: "bg-danger-soft text-danger-fg",
} as const;

const card = "ds-rise rounded-[26px] border border-border bg-surface p-[22px]";

function Kpi({ label, value, hint, tone = "plain" }: { label: string; value: ReactNode; hint: string; tone?: "plain" | "dark" | "pink" }) {
  return (
    <div
      className={cn(
        "ds-lift rounded-[22px] p-4",
        tone === "plain" && "border border-border bg-surface",
        tone === "dark" && "bg-primary text-primary-fg",
        tone === "pink" && "bg-primary-soft",
      )}
    >
      <div className={cn("text-xs", tone === "dark" ? "text-on-dark-accent" : "text-text-muted")}>{label}</div>
      <div className="font-num text-[30px] font-bold" dir="ltr">
        {value}
      </div>
      <div className={cn("text-xs", tone === "dark" ? "text-on-dark-muted" : "text-text-muted")}>{hint}</div>
    </div>
  );
}

/** الحضور · متوسط البيزكس · متوسط الموك · النقط */
export function KpiTiles({ data }: { data: StudentOverview }) {
  const att = data.attendance;
  const basics = data.stages.find((s) => s.stage === "basics");
  const advanced = data.stages.find((s) => s.stage === "advanced");
  return (
    <section aria-label="ملخص" className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
      <Kpi
        label="الحضور"
        value={att.total ? <span className={att.rate >= 80 ? "text-success-fg" : att.rate >= 50 ? "text-warning-fg" : "text-danger-fg"}>{att.rate}%</span> : "—"}
        hint={att.total ? `غاب ${att.absent} من ${att.total} حصة` : "لسه مفيش حصص"}
      />
      <Kpi label="متوسط البيزكس" value={basics?.average != null ? `${basics.average}%` : "—"} hint={basics ? `${basics.count} كويز` : "لسه مفيش كويزات"} />
      <Kpi
        label="متوسط الموك"
        tone="dark"
        value={advanced?.average_scaled != null ? String(advanced.average_scaled) : "—"}
        hint={advanced?.mocks ? `${advanced.mocks} موك · من 800` : "لسه مفيش موك"}
      />
      <Kpi
        label="النقط"
        tone="pink"
        value={<span className="text-primary-soft-fg">{data.points ? data.points.points.toLocaleString("en-US") : "—"}</span>}
        hint={data.points ? `${rankText(data.points.rank)} · ${data.points.of} طالب` : "مش في جروب"}
      />
    </section>
  );
}

/** الدرجات: the stage's last results as bars, Basics / Advanced tabs. */
export function ScoresCard({ data }: { data: StudentOverview }) {
  const [stage, setStage] = useState<CourseStage>(data.group?.stage ?? "basics");
  const bars = scoreBars(data.exams, stage);
  return (
    <section aria-label="الدرجات" className={cn(card, "lg:col-span-7")}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="text-[17px] font-semibold">الدرجات</h2>
        <div role="tablist" className="flex rounded-full bg-primary-soft p-1">
          {(["basics", "advanced"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={stage === s}
              onClick={() => setStage(s)}
              className={cn("rounded-full px-3.5 py-[7px] text-xs", stage === s ? "bg-primary text-primary-fg" : "text-text-muted")}
            >
              كورس {STAGE_NAME[s]}
            </button>
          ))}
        </div>
      </div>
      {bars.length ? (
        <>
          <div className="mt-[18px] flex h-[190px] items-end gap-2 border-b border-border pb-1">
            {bars.map((b, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={b.title}>
                <span className="font-num text-[11px] font-bold" style={{ color: TONE_COLOR[b.tone] }} dir="ltr">
                  {b.percent}%
                </span>
                <div className="w-full max-w-[44px] rounded-[10px_10px_4px_4px]" style={{ height: `${Math.max(b.percent, 3)}%`, background: TONE_COLOR[b.tone] }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-2">
            {bars.map((b, i) => (
              <span key={i} className="flex-1 text-center text-[11px] text-text-muted">
                {b.label}
              </span>
            ))}
          </div>
        </>
      ) : (
        <p className="mt-6 text-sm text-text-muted">لسه مفيش درجات في كورس {STAGE_NAME[stage]}.</p>
      )}
    </section>
  );
}

/** سجل الحضور: one square per session, oldest first. */
export function AttendanceCard({ data }: { data: StudentOverview }) {
  const att = data.attendance;
  return (
    <section aria-label="سجل الحضور" className={cn(card, "lg:col-span-7")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">سجل الحضور{att.recent.length ? ` · آخر ${att.recent.length} حصة` : ""}</h2>
        <div className="flex flex-wrap gap-2.5 text-[11px] text-text-muted">
          {Object.values(ATTENDANCE_LOOK).map((l) => (
            <span key={l.label} className="flex items-center gap-[5px]">
              <i className="size-2.5 rounded-[3px]" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      </div>
      {att.recent.length ? (
        <>
          <ul className="mt-4 flex flex-wrap gap-1.5">
            {att.recent.map((s) => (
              <li
                key={s.session_id}
                title={`${s.title} · ${dayMonth(s.starts_at)} · ${ATTENDANCE_LOOK[s.status].label}`}
                aria-label={`${s.title} · ${ATTENDANCE_LOOK[s.status].label}`}
                className="size-[26px] rounded-lg transition-transform duration-200 hover:scale-125"
                style={{ background: ATTENDANCE_LOOK[s.status].color }}
              />
            ))}
          </ul>
          <div className="mt-3.5 flex flex-wrap gap-4 text-[13px] text-text-muted">
            {att.by_stage.map((s) => (
              <span key={s.stage}>
                {STAGE_NAME[s.stage]}: {s.total} حصة · حضور {s.rate}%
              </span>
            ))}
            {att.avg_late_minutes != null ? <span>متوسط التأخير: {minutesText(att.avg_late_minutes)}</span> : null}
          </div>
        </>
      ) : (
        <p className="mt-6 text-sm text-text-muted">لسه مفيش حصص متسجّلة للطالب ده.</p>
      )}
    </section>
  );
}

const NOTE_DAY = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "long" });

/** ملاحظات الدكتورة (design Admin-Student, SPEC §12): newest first; "تظهر لولي الأمر" puts one in the
 * parent portal, "داخلية" keeps it here. */
export function NotesCard({ data }: { data: StudentOverview }) {
  const notes = useNoteActions(data.student.id);
  const [text, setText] = useState("");
  const [forParent, setForParent] = useState(false);
  async function add() {
    if (!text.trim()) return;
    try {
      await notes.add.mutateAsync({ body: text.trim(), visible_to_parent: forParent });
      setText("");
      setForParent(false);
    } catch {
      toast.error("تعذر حفظ الملاحظة");
    }
  }
  return (
    <section aria-label="ملاحظات الدكتورة" className="ds-rise rounded-[26px] bg-primary-soft p-[22px] lg:col-span-5">
      <h2 className="text-[17px] font-semibold">ملاحظات الدكتورة</h2>
      <ul className="mt-3 flex max-h-[300px] flex-col gap-2 overflow-y-auto">
        {data.notes.map((n) => (
          <li key={n.id} className="group rounded-2xl bg-surface p-3">
            <p className="whitespace-pre-line text-sm leading-[1.7]">{n.body}</p>
            <div className="mt-1.5 flex items-center gap-2 text-[11px] text-text-muted">
              <span>{NOTE_DAY.format(new Date(n.created_at))} · {n.visible_to_parent ? "تظهر لولي الأمر" : "داخلية"}</span>
              <span className="ms-auto flex gap-1">
                <button
                  type="button"
                  onClick={() => notes.update.mutate({ id: n.id, visible_to_parent: !n.visible_to_parent })}
                  aria-label={n.visible_to_parent ? "خليها داخلية" : "خليها تظهر لولي الأمر"}
                  title={n.visible_to_parent ? "خليها داخلية" : "خليها تظهر لولي الأمر"}
                  className="flex size-7 items-center justify-center rounded-full hover:bg-primary-soft hover:text-text"
                >
                  {n.visible_to_parent ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                </button>
                <button
                  type="button"
                  onClick={() => notes.remove.mutate(n.id)}
                  aria-label="امسح الملاحظة"
                  className="flex size-7 items-center justify-center rounded-full hover:bg-danger-soft hover:text-danger-fg"
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </span>
            </div>
          </li>
        ))}
        {data.notes.length === 0 ? <li className="text-[13px] text-text-muted">لسه مفيش ملاحظات.</li> : null}
      </ul>
      <form
        className="mt-3 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label className="block">
          <span className="sr-only">ملاحظة جديدة</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="اكتبي ملاحظة جديدة"
            className="w-full resize-y rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-sm leading-[1.7] outline-none focus:border-accent"
          />
        </label>
        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="flex cursor-pointer items-center gap-2 text-text-muted">
            <input type="checkbox" checked={forParent} onChange={(e) => setForParent(e.target.checked)} className="size-4 accent-[var(--accent)]" />
            تظهر لولي الأمر
          </label>
          <button type="submit" disabled={!text.trim() || notes.add.isPending} className="ds-press rounded-xl bg-primary px-4 py-2 font-semibold text-primary-fg disabled:opacity-40">
            ضيفي
          </button>
        </div>
      </form>
    </section>
  );
}

/** الكورسات: course access (direct grants can be removed; group grants follow the group). */
export function AccessCard({ data }: { data: StudentOverview }) {
  const student = data.student;
  const remove = useRemoveEnrollment();
  const [adding, setAdding] = useState(false);
  return (
    <section aria-label="الكورسات" className={cn(card, "lg:col-span-5")}>
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-semibold">الكورسات</h2>
        {!adding ? (
          <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-1 text-[13px] text-accent">
            <Plus size={15} aria-hidden /> إضافة كورس
          </button>
        ) : null}
      </div>
      <ul className="mt-3 flex flex-col gap-2">
        {student.enrollments.length === 0 ? <li className="text-sm text-text-muted">مفيش كورسات متاحة للطالب.</li> : null}
        {student.enrollments.map((e) => (
          <li key={`${e.source}-${e.course_id}`} className="flex items-center gap-2 rounded-2xl border border-border px-3.5 py-2.5 text-sm">
            <bdi dir="ltr" className="min-w-0 flex-1 truncate">
              {e.course_title}
            </bdi>
            <span className="flex-none text-xs text-text-muted">{e.source === "group" ? "عن طريق الجروب" : "مباشر"}</span>
            {e.source === "direct" ? (
              <button
                type="button"
                onClick={() => remove.mutate({ studentId: student.id, courseId: e.course_id })}
                className="flex-none text-text-subtle hover:text-danger-fg"
                aria-label={`شيل ${e.course_title}`}
              >
                <X size={15} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {adding ? <AddCourse studentId={student.id} taken={student.enrollments.map((e) => e.course_id)} onDone={() => setAdding(false)} /> : null}
    </section>
  );
}

// Loads the course list only when "إضافة كورس" is opened.
function AddCourse({ studentId, taken, onDone }: { studentId: number; taken: number[]; onDone: () => void }) {
  const { data: courses } = useCourses();
  const enroll = useEnrollStudent();
  const options = (courses ?? []).filter((c) => !taken.includes(c.id));
  return (
    <div className="mt-3 flex items-center gap-2">
      <Select
        onValueChange={async (v) => {
          try {
            await enroll.mutateAsync({ studentId, courseId: Number(v) });
            toast.success("اتضاف الكورس");
            onDone();
          } catch {
            // global toast
          }
        }}
      >
        <SelectTrigger aria-label="اختاري كورس">
          <SelectValue placeholder={courses ? (options.length ? "اختاري كورس" : "كل الكورسات متاحة له") : "بيحمّل…"} />
        </SelectTrigger>
        <SelectContent>
          {options.map((c) => (
            <SelectItem key={c.id} value={String(c.id)}>
              {c.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <button type="button" onClick={onDone} className="text-[13px] text-text-muted">
        إلغاء
      </button>
    </div>
  );
}

/** Exam history rows (newest first). */
export function ExamsCard({ data }: { data: StudentOverview }) {
  return (
    <section aria-label="الامتحانات" className="ds-rise rounded-[26px] border border-border bg-surface px-3 py-2.5">
      <h2 className="px-3 pb-1 pt-2 text-[17px] font-semibold">الامتحانات</h2>
      {data.exams.length === 0 ? (
        <p className="px-3 pb-3 text-sm text-text-muted">لسه محلّش أي امتحان.</p>
      ) : (
        <ul>
          {data.exams.map((e) => {
            const tone = scoreTone(e.percentage);
            return (
              <li
                key={e.attempt_id}
                className="grid grid-cols-[minmax(0,2fr)_90px] items-center gap-3 rounded-[14px] p-3 text-sm transition-colors hover:bg-primary-soft sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_90px]"
              >
                <bdi dir="ltr" className="truncate text-start font-medium">
                  {e.exam_title}
                </bdi>
                <span className="hidden text-xs text-text-muted sm:block">{examKind(e.stage) ?? e.course_title}</span>
                <span className="hidden text-xs text-text-muted sm:block">{e.submitted_at ? dayMonth(e.submitted_at) : ""}</span>
                <strong className={cn("rounded-[10px] py-[5px] text-center font-num", TONE_CHIP[tone])} dir="ltr">
                  {e.scaled != null ? e.scaled : `${e.score_points} / ${e.total_points}`}
                </strong>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
