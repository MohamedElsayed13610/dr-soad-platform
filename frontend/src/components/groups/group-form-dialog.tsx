"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCourses } from "@/hooks/use-courses";
import type { GroupPayload } from "@/hooks/use-groups";
import { ApiError } from "@/lib/api";
import { courseTag } from "@/lib/courses";

const NO_COURSE = "none";

/** Name, current course and schedule of a group (SPEC §4). Used to create and to edit. */
export function GroupFormDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  initial,
  pending,
  error,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel: string;
  initial?: { name: string; course_id: number | null; schedule_text: string };
  pending: boolean;
  error: unknown;
  onSubmit: (payload: GroupPayload) => void;
}) {
  const { data: courses } = useCourses();
  const [courseId, setCourseId] = useState<string>(initial?.course_id ? String(initial.course_id) : NO_COURSE);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    onSubmit({
      name: String(form.get("name") || "").trim(),
      schedule_text: String(form.get("schedule_text") || "").trim(),
      course_id: courseId === NO_COURSE ? null : Number(courseId),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>كورس الجروب بيحدد هو في البيزكس ولا الأدفانسد.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="group-name">اسم الجروب</Label>
            <Input id="group-name" name="name" required minLength={2} maxLength={140} defaultValue={initial?.name} placeholder="EST بيزكس · السبت" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>الكورس</Label>
            <Select value={courseId} onValueChange={setCourseId}>
              <SelectTrigger><SelectValue placeholder="اختاري الكورس" /></SelectTrigger>
              <SelectContent>
                {/* A course is changed or promoted, never removed (the API keeps it on null). */}
                {!initial?.course_id ? <SelectItem value={NO_COURSE}>من غير كورس دلوقتي</SelectItem> : null}
                {courses?.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    <bdi dir="ltr">{c.title}</bdi> · {courseTag(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="group-schedule">المواعيد</Label>
            <Input id="group-schedule" name="schedule_text" maxLength={200} defaultValue={initial?.schedule_text} placeholder="السبت والثلاثاء · 5:00 م" />
          </div>
          {error ? <p className="text-body-sm text-danger-fg">{error instanceof ApiError ? error.message : "حصلت مشكلة، جربي تاني"}</p> : null}
          <Button loading={pending}>{submitLabel}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
