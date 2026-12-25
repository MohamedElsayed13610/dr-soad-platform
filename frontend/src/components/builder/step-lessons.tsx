"use client";

import { Minus, Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ErrorState } from "@/components/ui/error-state";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { useBankLessons } from "@/hooks/use-bank";
import { ApiError } from "@/lib/api";
import { availText, evenSplit, largestRemainder, lessonColor, sumText } from "@/lib/builder";
import type { CourseTrack } from "@/lib/courses";
import type { BankDifficulty, Blueprint } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface TargetOption {
  value: string; // "g:<group id>" or "c:<course id>"
  label: string;
  courseId: number;
  groupId: number | null;
  track: CourseTrack;
}

export interface StepLessonsValues {
  title: string;
  durationMinutes: number;
  target: TargetOption;
  blueprint: Blueprint;
}

interface Row {
  lessonId: number;
  percent: number;
}

const field =
  "h-[46px] w-full rounded-[14px] border border-border bg-surface px-3.5 text-[15px] text-text outline-none focus:border-accent focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--theme-accent)_15%,transparent)]";
const LEVELS: { key: BankDifficulty; label: string; look: string }[] = [
  { key: "easy", label: "سهل", look: "bg-success-soft text-success-fg" },
  { key: "medium", label: "متوسط", look: "bg-warning-soft text-warning-fg" },
  { key: "hard", label: "صعب", look: "bg-danger-soft text-danger-fg" },
];
const DEFAULT_SPLIT: Record<BankDifficulty, number> = { easy: 30, medium: 50, hard: 20 };

function Label({ children }: { children: ReactNode }) {
  return <span className="text-[13px] text-text-muted">{children}</span>;
}

/** Step 1 (design Admin-Builder): name, total, duration, who takes it, lessons with a percentage each,
 *  optional difficulty split, and the dark summary with "اسحب الأسئلة وعاين". */
export function StepLessons({
  targets,
  initial,
  lockedTarget,
  pending,
  error,
  onSubmit,
}: {
  targets: TargetOption[];
  initial?: Partial<StepLessonsValues>;
  lockedTarget?: boolean;
  pending: boolean;
  error: string | null;
  onSubmit: (values: StepLessonsValues) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [total, setTotal] = useState(initial?.blueprint?.total ?? 20);
  const [duration, setDuration] = useState(String(initial?.durationMinutes ?? 30));
  const [targetValue, setTargetValue] = useState(initial?.target?.value ?? "");
  const [rows, setRows] = useState<Row[]>(initial?.blueprint?.lessons.map((l) => ({ lessonId: l.lesson_id, percent: l.percent })) ?? []);
  const [split, setSplit] = useState<Record<BankDifficulty, number> | null>(initial?.blueprint?.difficulty ?? null);
  const [picking, setPicking] = useState(false);
  const target = targets.find((t) => t.value === targetValue) ?? initial?.target;
  const track: CourseTrack = target?.track ?? "est";
  const lessons = useBankLessons(track);
  const byId = new Map((lessons.data?.courses ?? []).flatMap((c) => c.lessons).map((l) => [l.id, l]));
  const counts = largestRemainder(total, rows.map((r) => r.percent));
  const sum = rows.reduce((a, r) => a + r.percent, 0);
  const sumState = sumText(sum);
  const short = rows.some((r, i) => (byId.get(r.lessonId)?.count ?? 0) < counts[i]!);
  const splitSum = split ? split.easy + split.medium + split.hard : 100;
  const minutes = Number(duration);
  const ready = title.trim().length >= 2 && !!target && rows.length > 0 && sumState.ok && !short && splitSum === 100 && minutes >= 1 && minutes <= 600;

  function addLesson(id: number) {
    const next = [...rows.map((r) => r.lessonId), id];
    const percents = evenSplit(next.length);
    setRows(next.map((lessonId, i) => ({ lessonId, percent: percents[i]! })));
    setPicking(false);
  }

  function removeLesson(id: number) {
    const next = rows.filter((r) => r.lessonId !== id).map((r) => r.lessonId);
    const percents = evenSplit(next.length);
    setRows(next.map((lessonId, i) => ({ lessonId, percent: percents[i]! })));
  }

  function changeTarget(value: string) {
    const next = targets.find((t) => t.value === value);
    if (next && target && next.track !== target.track) setRows([]); // lessons belong to one track
    setTargetValue(value);
  }

  function submit() {
    if (!ready || !target) return;
    onSubmit({
      title: title.trim(),
      durationMinutes: minutes,
      target,
      blueprint: { total, lessons: rows.map((r) => ({ lesson_id: r.lessonId, percent: r.percent })), difficulty: split },
    });
  }

  const notAdded = (lessons.data?.courses ?? []).map((c) => ({ ...c, lessons: c.lessons.filter((l) => !rows.some((r) => r.lessonId === l.id)) }));

  return (
    <div className="mt-[22px] flex flex-wrap items-start gap-5">
      <section className="flex min-w-0 flex-[1_1_560px] flex-col gap-3.5">
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
          <label className="flex flex-col gap-1.5">
            <Label>اسم الامتحان</Label>
            <input dir="auto" maxLength={180} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Quiz · Linear Equations" className={field} />
          </label>
          <label className="flex flex-col gap-1.5">
            <Label>لمين الامتحان؟</Label>
            {lockedTarget ? (
              <span className={cn(field, "flex items-center truncate bg-primary-soft")}>{target?.label}</span>
            ) : (
              <select value={targetValue} onChange={(e) => changeTarget(e.target.value)} className={field}>
                <option value="">اختار الجروب</option>
                {targets.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            )}
          </label>
          <div className="flex flex-col gap-1.5">
            <Label>عدد الأسئلة</Label>
            <div className="flex h-[46px] items-center overflow-hidden rounded-[14px] border border-border bg-surface">
              <button type="button" onClick={() => setTotal((t) => Math.max(5, t - 5))} aria-label="أقل" className="flex size-[46px] items-center justify-center bg-primary-soft text-text">
                <Minus size={18} />
              </button>
              <strong className="flex-1 text-center font-num text-xl" aria-live="polite">
                {total}
              </strong>
              <button type="button" onClick={() => setTotal((t) => Math.min(100, t + 5))} aria-label="أكتر" className="flex size-[46px] items-center justify-center bg-primary-soft text-text">
                <Plus size={18} />
              </button>
            </div>
          </div>
          <label className="flex flex-col gap-1.5">
            <Label>المدة بالدقايق</Label>
            <input inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value.replace(/\D/g, "").slice(0, 3))} className={cn(field, "font-num")} />
          </label>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold">الدروس ونسبة كل درس</h2>
          <span className="text-[13px] text-text-muted">حرّك الشريط عشان تغيّر النسبة</span>
        </div>

        {target && lessons.error ? (
          <ErrorState message={lessons.error instanceof ApiError ? lessons.error.message : "مقدرناش نحمّل دروس البنك، جرّبي تاني"} onRetry={() => lessons.refetch()} />
        ) : null}

        {rows.map((row, i) => {
          const lesson = byId.get(row.lessonId);
          const avail = availText(lesson?.count ?? 0, counts[i]!);
          return (
            <div
              key={row.lessonId}
              className="ds-rise grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-[22px] border border-border bg-surface px-[18px] py-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_auto]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 flex-none rounded-[3px]" style={{ background: lessonColor(i) }} aria-hidden />
                  <bdi dir="ltr" className="truncate text-[15px] font-semibold">
                    {lesson?.title ?? "…"}
                  </bdi>
                </div>
                <div className={cn("mt-0.5 text-xs", avail.short ? "text-danger-fg" : "text-text-muted")}>{avail.text}</div>
              </div>
              <label className="order-last col-span-2 block sm:order-none sm:col-span-1">
                <span className="sr-only">نسبة {lesson?.title}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={row.percent}
                  onChange={(e) => setRows((rs) => rs.map((r) => (r.lessonId === row.lessonId ? { ...r, percent: Number(e.target.value) } : r)))}
                  className="w-full accent-accent"
                />
              </label>
              <div className="flex items-center gap-2.5">
                <strong className="min-w-[52px] text-center font-num text-xl text-accent">{row.percent}%</strong>
                <span className="min-w-[56px] rounded-full bg-primary px-3 py-1.5 text-center font-num text-[13px] text-primary-fg">{counts[i]} س</span>
                <button type="button" onClick={() => removeLesson(row.lessonId)} aria-label={`شيل ${lesson?.title ?? "الدرس"}`} className="flex size-8 items-center justify-center rounded-lg text-text-muted hover:bg-danger-soft hover:text-danger-fg">
                  <X size={16} />
                </button>
              </div>
            </div>
          );
        })}

        {!target ? (
          <p className="rounded-[18px] border-[1.5px] border-dashed border-border p-4 text-sm text-text-muted">اختار الجروب الأول عشان تظهر دروس البنك.</p>
        ) : picking ? (
          <div className="rounded-[22px] border border-border bg-surface p-3">
            {lessons.isLoading ? (
              <Skeleton className="h-24 rounded-xl" />
            ) : lessons.error ? (
              <p className="p-2 text-sm text-danger-fg">مقدرناش نحمّل دروس البنك، جرّبي تاني من فوق</p>
            ) : notAdded.every((c) => !c.lessons.length) ? (
              <p className="p-2 text-sm text-text-muted">كل دروس بيزكس {track.toUpperCase()} اتضافت.</p>
            ) : (
              notAdded.map((c) =>
                c.lessons.length ? (
                  <div key={c.id}>
                    {notAdded.length > 1 ? (
                      <div className="px-2 pt-2 text-xs text-text-subtle">
                        <bdi dir="ltr">{c.title}</bdi>
                      </div>
                    ) : null}
                    <div className="flex flex-wrap gap-2 p-1.5">
                      {c.lessons.map((l) => (
                        <button key={l.id} type="button" onClick={() => addLesson(l.id)} className="ds-press flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:border-accent">
                          <bdi dir="ltr">{l.title}</bdi>
                          <span className="rounded-full bg-primary-soft px-2 font-num text-xs">{l.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null,
              )
            )}
            <button type="button" onClick={() => setPicking(false)} className="mt-1 px-2 text-xs text-text-muted underline">
              قفل
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setPicking(true)} className="h-[50px] rounded-[18px] border-[1.5px] border-dashed border-[var(--brand-300,#F3B6C6)] text-sm text-accent">
            + ضيفي درس من البنك
          </button>
        )}

        <div className="rounded-[22px] border border-border bg-surface p-[18px]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">توزيع الصعوبة</h2>
            <label className="flex items-center gap-2 text-xs text-text-muted">
              اختياري
              <Switch checked={!!split} onCheckedChange={(on) => setSplit(on ? DEFAULT_SPLIT : null)} aria-label="حدد توزيع الصعوبة" />
            </label>
          </div>
          {split ? (
            <>
              <div className="mt-3 flex h-10 overflow-hidden rounded-[14px] text-[13px] font-semibold">
                {LEVELS.map((l) =>
                  split[l.key] ? (
                    <div key={l.key} className={cn("flex items-center justify-center transition-[flex] duration-300", l.look)} style={{ flex: split[l.key] }}>
                      {l.label} {split[l.key]}%
                    </div>
                  ) : null,
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {LEVELS.map((l) => (
                  <div key={l.key} className="flex items-center justify-between rounded-xl border border-border px-1.5 py-1">
                    <button type="button" aria-label={`${l.label} أقل`} onClick={() => setSplit((s) => s && { ...s, [l.key]: Math.max(0, s[l.key] - 5) })} className="flex size-7 items-center justify-center rounded-lg bg-primary-soft">
                      <Minus size={14} />
                    </button>
                    <span className="text-xs">
                      {l.label} <b className="font-num">{split[l.key]}%</b>
                    </span>
                    <button type="button" aria-label={`${l.label} أكتر`} onClick={() => setSplit((s) => s && { ...s, [l.key]: Math.min(100, s[l.key] + 5) })} className="flex size-7 items-center justify-center rounded-lg bg-primary-soft">
                      <Plus size={14} />
                    </button>
                  </div>
                ))}
              </div>
              {splitSum !== 100 ? <p className="mt-2 text-xs text-danger-fg">مجموع الصعوبة {splitSum}% — لازم يبقى 100%</p> : null}
            </>
          ) : (
            <p className="mt-2 text-xs text-text-muted">مقفول: الأسئلة بتتسحب من كل المستويات.</p>
          )}
        </div>
      </section>

      <aside className="relative min-w-[280px] flex-[0_1_340px] overflow-hidden rounded-[28px] bg-deep p-6 text-on-dark lg:sticky lg:top-6" aria-label="ملخص الامتحان">
        <div aria-hidden className="pointer-events-none absolute -left-[90px] -top-[90px] size-[260px] rounded-full bg-accent opacity-25 blur-[60px]" />
        <div className="relative">
          <div className="text-[13px] text-on-dark-accent">ملخص الامتحان</div>
          <div className="mt-1.5 font-num text-5xl font-bold leading-[1.1]">
            {total}
            <span className="font-sans text-base font-normal text-on-dark-muted"> سؤال · {minutes || 0} دقيقة</span>
          </div>
          <div className="mt-4 flex h-4 overflow-hidden rounded-[10px] bg-on-dark-tint">
            {rows.map((r, i) => (
              <div key={r.lessonId} className="transition-[flex] duration-300" style={{ flex: r.percent, background: lessonColor(i) }} />
            ))}
          </div>
          <div className="mt-3.5 flex flex-col gap-2 text-sm">
            {rows.map((r, i) => (
              <div key={r.lessonId} className="flex items-center gap-2">
                <span className="size-2.5 rounded-[3px]" style={{ background: lessonColor(i) }} />
                <bdi dir="ltr" className="min-w-0 flex-1 truncate text-start">
                  {byId.get(r.lessonId)?.title ?? "…"}
                </bdi>
                <strong className="font-num">{counts[i]}</strong>
              </div>
            ))}
          </div>
          <div className={cn("mt-4 rounded-[14px] px-3.5 py-3 text-[13px]", sumState.ok ? "bg-[rgb(126_224_176/0.15)] text-[#9BEBC4]" : "bg-[rgb(242_196_107/0.18)] text-[#F7D58A]")}>
            {rows.length ? sumState.text : "ضيف درس واحد على الأقل"}
          </div>
          <p className="mt-2.5 text-xs leading-[1.7] text-on-dark-muted">
            الأسئلة بتتسحب عشوائي من البنك مرة واحدة، وكل الطلبة بياخدوا نفس الأسئلة. تقدر تبدّل أي سؤال في الخطوة الجاية.
          </p>
          {error ? (
            <p role="alert" className="mt-3 rounded-xl bg-[rgb(255_123_123/0.18)] px-3 py-2 text-sm text-[#FFB1B1]">
              {error}
            </p>
          ) : null}
          <button type="button" onClick={submit} disabled={!ready || pending} className="ds-press mt-[18px] h-[50px] w-full rounded-2xl bg-accent text-base font-semibold text-on-accent disabled:opacity-50">
            {pending ? "بيسحب الأسئلة…" : "اسحب الأسئلة وعاين"}
          </button>
        </div>
      </aside>
    </div>
  );
}
