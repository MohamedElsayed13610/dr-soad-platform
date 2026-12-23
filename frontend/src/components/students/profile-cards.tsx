"use client";

import { Eye, EyeOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useNoteActions } from "@/hooks/use-parent-admin";
import type { StudentOverview } from "@/lib/types";
import { cn } from "@/lib/utils";

const card = "ds-rise rounded-[24px] border border-border bg-surface p-[18px] shadow-[var(--shadow-1)] sm:p-[22px]";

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
      toast.error("مقدرناش نحفظ الملاحظة، جرّبي تاني");
    }
  }
  return (
    <section aria-label="ملاحظات الدكتورة" className="ds-rise rounded-[24px] bg-primary-soft p-[18px] sm:p-[22px] lg:col-span-5">
      <h2 className="font-display text-2xl font-normal">ملاحظات الدكتورة</h2>
      <ul className="mt-3 flex max-h-[300px] flex-col gap-2 overflow-y-auto">
        {data.notes.map((n) => (
          <li key={n.id} className="group rounded-2xl bg-surface p-3">
            <p className="whitespace-pre-line text-sm leading-[1.7]">{n.body}</p>
            <div className="mt-1 flex items-center gap-2 text-xs text-text-muted">
              <span>{NOTE_DAY.format(new Date(n.created_at))} · {n.visible_to_parent ? "تظهر لولي الأمر" : "داخلية"}</span>
              <span className="ms-auto flex gap-1">
                <button
                  type="button"
                  onClick={() => notes.update.mutate({ id: n.id, visible_to_parent: !n.visible_to_parent })}
                  aria-label={n.visible_to_parent ? "خليها داخلية" : "خليها تظهر لولي الأمر"}
                  title={n.visible_to_parent ? "خليها داخلية" : "خليها تظهر لولي الأمر"}
                  className="flex size-11 items-center justify-center rounded-full hover:bg-primary-soft hover:text-text"
                >
                  {n.visible_to_parent ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                </button>
                <button
                  type="button"
                  onClick={() => notes.remove.mutate(n.id)}
                  aria-label="امسحي الملاحظة"
                  className="flex size-11 items-center justify-center rounded-full hover:bg-danger-soft hover:text-danger-fg"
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
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-text-muted">
            <input type="checkbox" checked={forParent} onChange={(e) => setForParent(e.target.checked)} className="size-5 accent-[var(--accent)]" />
            تظهر لولي الأمر
          </label>
          <button type="submit" disabled={!text.trim() || notes.add.isPending} className="ds-press min-h-11 rounded-[14px] bg-primary px-5 text-sm font-semibold text-primary-fg disabled:opacity-40">
            ضيفي
          </button>
        </div>
      </form>
    </section>
  );
}

/** الدروس: what the student sees, all through the group (SPEC §16 D2: no direct enrolment). */
export function AccessCard({ data, className }: { data: StudentOverview; className?: string }) {
  const student = data.student;
  return (
    <section aria-label="الدروس" className={cn(card, "lg:col-span-5", className)}>
      <h2 className="font-display text-2xl font-normal">الدروس</h2>
      <p className="mt-0.5 text-xs text-text-muted">بتيجي من مرحلة الجروب. عشان تغيّريها انقليه لجروب تاني.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {student.enrollments.length === 0 ? <li className="text-sm text-text-muted">لسه مش في جروب، فمفيش دروس ظاهرة له.</li> : null}
        {student.enrollments.map((e) => (
          <li key={e.course_id} className="flex items-center gap-2 rounded-2xl border border-border px-3.5 py-2.5 text-sm">
            <bdi dir="ltr" className="min-w-0 flex-1 truncate">
              {e.course_title}
            </bdi>
            <span className="flex-none text-xs text-text-muted">عن طريق الجروب</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
