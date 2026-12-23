"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import type { GroupPayload } from "@/hooks/use-groups";
import type { CourseStage, CourseTrack } from "@/lib/courses";
import { groupFormError, studentCount } from "@/lib/groups";
import { OBJECT_PAIRS, pairBackground } from "@/lib/object-palette";
import { cn } from "@/lib/utils";

export type GroupFormValues = Required<Pick<GroupPayload, "name" | "track" | "stage" | "schedule_text">> & { color_key?: number };

const TRACK_OPTIONS: [CourseTrack, string][] = [["est", "EST"], ["sat", "SAT"]];
const STAGE_OPTIONS: [CourseStage, string][] = [["basics", "بيزكس"], ["advanced", "أدفانسد"]];

// design v2 Main.dc.html, «جروب جديد» dialog.
const STAGE_NOTE: Record<CourseStage, string> = {
  basics: "البيزكس: دروس وكويزات، وتحليلاته بنسبة كل درس.",
  advanced: "الأدفانسد: موك من امتحانات حقيقية، وتحليلاته بسكور الموك. ودروس البيزكس بتفضل ظاهرة للطلبة كمراجعة.",
};

function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-[14px] border border-border bg-surface-2 p-1">
        {options.map(([v, text]) => {
          const on = v === value;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(v)}
              className={cn("ds-press min-h-11 rounded-[10px] text-[15px] font-semibold transition-colors", on ? "bg-deep text-on-dark" : "text-text-muted hover:text-text")}
            >
              <bdi>{text}</bdi>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The box colour (PHASE-R R5.2). Nothing picked on a new group: it takes the next colour in turn. */
function ColorPicker({ value, onChange, automatic }: { value: number | null; onChange: (v: number) => void; automatic: boolean }) {
  const picked = value === null ? null : OBJECT_PAIRS[value];
  return (
    <div className="flex flex-col gap-1.5">
      <Label id="group-color-label">اللون</Label>
      <div role="radiogroup" aria-labelledby="group-color-label" className="flex flex-wrap gap-1">
        {OBJECT_PAIRS.map((pair, i) => {
          const on = i === value;
          return (
            <button
              key={pair.front}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={pair.name}
              title={pair.name}
              onClick={() => onChange(i)}
              className="flex size-11 items-center justify-center rounded-full"
            >
              <span
                aria-hidden
                className={cn("size-8 rounded-full transition-transform duration-200", on ? "scale-110 ring-[3px] ring-text ring-offset-2 ring-offset-surface" : "")}
                style={{ background: pairBackground(pair) }}
              />
            </button>
          );
        })}
      </div>
      <p className="text-[13px] text-text-muted">{picked ? `${picked.name}: للصندوق وفولدرات طلبته.` : automatic ? "لو ما اخترتيش، هياخد اللون اللي عليه الدور." : ""}</p>
    </div>
  );
}

/** Name, track + stage and schedule of a group (SPEC §16 D3: the stage is picked here, never a
 * course). Used to create, to edit, and as «جروب جديد» when moving picked students (`moving`). */
export function GroupFormDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  initial,
  moving,
  pending,
  error,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel?: string;
  initial?: { name: string; track: CourseTrack | null; stage: CourseStage | null; schedule_text: string; color_key?: number };
  /** How many picked students go to the new group (design start="move"). */
  moving?: number;
  pending: boolean;
  error: unknown;
  onSubmit: (values: GroupFormValues) => void;
}) {
  const [track, setTrack] = useState<CourseTrack>(initial?.track ?? "est");
  const [stage, setStage] = useState<CourseStage>(initial?.stage ?? "basics");
  const [color, setColor] = useState<number | null>(initial?.color_key ?? null);
  const [nameError, setNameError] = useState("");

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") || "").trim();
    if (!name) return setNameError("اكتبي اسم الجروب");
    const values: GroupFormValues = { name, track, stage, schedule_text: String(form.get("schedule_text") || "").trim() };
    if (color !== null) values.color_key = color;
    onSubmit(values);
  }

  const sub = initial
    ? "تغيير المرحلة بيغيّر الدروس اللي الطلبة شايفينها، ونقطهم زي ما هي."
    : moving
      ? `${studentCount(moving)} هيتنقلوا له بنقطهم`
      : "هيتعمل فاضي، وتضيفي الطلبة بعدين";
  const save = submitLabel ?? (moving ? `اعملي الجروب وانقلي ${studentCount(moving)}` : "اعملي الجروب");
  const apiError = groupFormError(error);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{sub}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="group-name">اسم الجروب</Label>
            <Input
              id="group-name"
              name="name"
              maxLength={140}
              defaultValue={initial?.name}
              placeholder="مثال: EST الخميس"
              onChange={() => nameError && setNameError("")}
              aria-invalid={nameError ? true : undefined}
              autoFocus
            />
          </div>
          <Segments label="التراك" options={TRACK_OPTIONS} value={track} onChange={setTrack} />
          <Segments label="المرحلة" options={STAGE_OPTIONS} value={stage} onChange={setStage} />
          <p className="rounded-[14px] bg-primary-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-text">{STAGE_NOTE[stage]}</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="group-schedule">الميعاد</Label>
            <Input id="group-schedule" name="schedule_text" maxLength={200} defaultValue={initial?.schedule_text} placeholder="مثال: الخميس، 6:00 م" />
          </div>
          <ColorPicker value={color} onChange={setColor} automatic={!initial} />
          {nameError || apiError ? <p role="alert" className="text-body-sm text-danger-fg">{nameError || apiError}</p> : null}
          <div className="flex gap-2">
            <Button loading={pending} className="flex-1">{save}</Button>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>إلغاء</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
