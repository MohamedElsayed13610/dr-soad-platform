"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { BuilderHeader } from "@/components/builder/builder-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useAcademySettings } from "@/hooks/use-admin-settings";
import { useCourses } from "@/hooks/use-courses";
import { useCreateMock } from "@/hooks/use-exams";
import { useGroupsBoard } from "@/hooks/use-groups";
import { ApiError } from "@/lib/api";
import { MOCK_STEPS, TEMPLATES } from "@/lib/mock";
import type { MockTemplate } from "@/lib/types";
import { cn } from "@/lib/utils";

const field =
  "h-[46px] w-full rounded-[14px] border border-border bg-surface px-3.5 text-[15px] text-text outline-none focus:border-accent focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--theme-accent)_15%,transparent)]";

function Label({ children }: { children: ReactNode }) {
  return <span className="text-[13px] text-text-muted">{children}</span>;
}

/** SPEC §6.2 step 1: template, source ("EST يناير 2025"), who takes it, duration. Saves an empty draft. */
export default function NewMockPage() {
  const router = useRouter();
  const create = useCreateMock();
  const settings = useAcademySettings();
  const board = useGroupsBoard();
  const courses = useCourses();
  const [template, setTemplate] = useState<MockTemplate>("est1_math");
  const [label, setLabel] = useState("");
  const [title, setTitle] = useState("");
  const [targetValue, setTargetValue] = useState("");
  const [duration, setDuration] = useState<string | null>(null);

  // EST advanced groups first, then "كل طلبة <course>" for each EST advanced course.
  const targets = [
    ...(board.data?.advanced ?? [])
      .filter((g) => g.course_id && g.track === "est")
      .map((g) => ({ value: `g:${g.id}`, label: g.name, courseId: g.course_id as number, groupId: g.id as number | null })),
    ...(courses.data ?? [])
      .filter((c) => c.stage === "advanced" && c.track === "est")
      .map((c) => ({ value: `c:${c.id}`, label: `كل طلبة ${c.title}`, courseId: c.id, groupId: null })),
  ];
  const target = targets.find((t) => t.value === targetValue) ?? null;
  const minutes = Number(duration ?? settings.data?.est_mock_minutes ?? 70);
  const size = TEMPLATES.find((t) => t.value === template)?.questions ?? 50;
  const ready = label.trim().length >= 2 && !!target && minutes >= 10 && minutes <= 300;
  const scale = settings.data;

  async function submit() {
    if (!ready || !target) return;
    try {
      const exam = await create.mutateAsync({
        template, source_label: label.trim(), title: title.trim() || null, course_id: target.courseId, group_id: target.groupId, duration_minutes: minutes,
      });
      router.push(`/admin/exams/${exam.id}/mock`);
    } catch {
      // shown in the summary
    }
  }

  if (board.isLoading || courses.isLoading || settings.isLoading) {
    return (
      <div>
        <BuilderHeader step={1} title="موك جديد" steps={MOCK_STEPS} crumb="جديد" />
        <Skeleton className="mt-6 h-96 rounded-[22px]" />
      </div>
    );
  }

  return (
    <div>
      <BuilderHeader step={1} title="موك جديد" steps={MOCK_STEPS} crumb="جديد" />
      <div className="mt-[22px] flex flex-wrap items-start gap-5">
        <section className="flex min-w-0 flex-[1_1_560px] flex-col gap-4">
          <div>
            <h2 className="text-[17px] font-semibold">القالب</h2>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="القالب">
              {TEMPLATES.map((t) => {
                const on = template === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!t.ready}
                    onClick={() => setTemplate(t.value)}
                    className={cn(
                      "ds-press flex flex-col items-start gap-1 rounded-[22px] border p-[18px] text-start transition-colors disabled:cursor-not-allowed disabled:opacity-55",
                      on ? "border-accent bg-primary-soft" : "border-border bg-surface hover:border-accent/50",
                    )}
                  >
                    <span dir="ltr" className="font-num text-lg font-bold">{t.label}</span>
                    <span className="text-[13px] text-text-muted">
                      {t.ready ? <>موديول واحد · <span className="font-num">{t.questions}</span> سؤال</> : "موديولين · جاي في مرحلة لاحقة"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
            <label className="flex flex-col gap-1.5">
              <Label>المصدر</Label>
              <input dir="auto" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="EST يناير 2025" className={field} />
            </label>
            <label className="flex flex-col gap-1.5">
              <Label>اسم الموك (اختياري)</Label>
              <input dir="auto" maxLength={180} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={label.trim() || "Dec EST Camp Mock"} className={field} />
            </label>
            <label className="flex flex-col gap-1.5">
              <Label>لمين الموك؟</Label>
              <select value={targetValue} onChange={(e) => setTargetValue(e.target.value)} className={field}>
                <option value="">اختار الجروب</option>
                {targets.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <Label>المدة بالدقايق</Label>
              <input
                inputMode="numeric"
                value={duration ?? String(settings.data?.est_mock_minutes ?? 70)}
                onChange={(e) => setDuration(e.target.value.replace(/\D/g, "").slice(0, 3))}
                className={cn(field, "font-num")}
              />
            </label>
          </div>
          {targets.length === 0 ? (
            <p className="rounded-[18px] bg-warning-soft px-4 py-3 text-sm text-warning-fg">مفيش كورس أدفانسد EST لسه. اعمليه من صفحة الكورسات الأول.</p>
          ) : null}
          <p className="text-[13px] text-text-muted">
            بعد كده هترفعي صور أسئلة الامتحان الحقيقي (أو ملف PDF) وتكتبي المفتاح وتحددي درس كل سؤال.
          </p>
        </section>

        <aside className="relative min-w-[280px] flex-[0_1_340px] overflow-hidden rounded-[28px] bg-deep p-6 text-on-dark" aria-label="ملخص الموك">
          <div aria-hidden className="pointer-events-none absolute -left-[90px] -top-[90px] size-[260px] rounded-full bg-accent opacity-25 blur-[60px]" />
          <div className="relative">
            <div className="text-[13px] text-on-dark-accent">ملخص الموك</div>
            <div className="mt-1.5 font-num text-5xl font-bold leading-[1.1]">
              {size}
              <span className="font-sans text-base font-normal text-on-dark-muted"> سؤال · <span className="font-num">{minutes || 0}</span> دقيقة</span>
            </div>
            <div className="mt-3 text-sm text-on-dark-muted">
              <bdi dir="rtl">{target?.label ?? "لسه ما اخترتيش الجروب"}</bdi>
            </div>
            {scale ? (
              <div className="mt-3 rounded-xl bg-on-dark-tint px-3 py-2 text-[13px] text-on-dark-muted">
                السكور من <span className="font-num">800</span> = الصح × <span className="font-num">{scale.scaled_per_correct}</span> + <span className="font-num">{scale.scaled_base}</span>
              </div>
            ) : null}
            {create.error ? (
              <p role="alert" className="mt-3 rounded-xl bg-[rgb(255_123_123/0.18)] px-3 py-2 text-sm text-[#FFB1B1]">
                {create.error instanceof ApiError ? create.error.message : "تعذر حفظ الموك"}
              </p>
            ) : null}
            <button
              type="button"
              onClick={submit}
              disabled={!ready || create.isPending}
              className="ds-press mt-[18px] h-[50px] w-full rounded-2xl bg-accent text-base font-semibold text-on-accent disabled:opacity-50"
            >
              {create.isPending ? "بيتحفظ…" : "كمّلي: ارفعي الأسئلة"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
