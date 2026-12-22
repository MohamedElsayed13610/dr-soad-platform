"use client";

import { useStages } from "@/hooks/use-groups";
import { stageKey } from "@/lib/courses";

/** «المرحلة» picker (SPEC §16 D1: no course is ever picked; the backend resolves the stage's
 * course). A native select named `stage_key` («est:basics»); read it with parseStageKey. */
export function StageSelect({ id = "stage_key", currentCourseId, required = true }: { id?: string; currentCourseId?: number | null; required?: boolean }) {
  const { data: stages } = useStages();
  const current = stages?.find((s) => s.course_id !== null && s.course_id === currentCourseId);
  return (
    <select
      id={id}
      name="stage_key"
      required={required}
      // Remounts once the stages arrive, so an edit form opens on the record's stage.
      key={stages ? "ready" : "loading"}
      defaultValue={current ? stageKey(current.track, current.stage) : ""}
      className="h-11 rounded-md border border-border bg-surface px-3 text-body-sm"
    >
      <option value="" disabled>
        {stages ? "اختاري المرحلة" : "بيحمّل…"}
      </option>
      {stages?.map((s) => (
        <option key={stageKey(s.track, s.stage)} value={stageKey(s.track, s.stage)} disabled={s.course_id === null}>
          {s.label}
        </option>
      ))}
    </select>
  );
}

/** Stage options for list filters, by the stage's course id. */
export function useStageFilterOptions(): { value: string; label: string }[] {
  const { data: stages } = useStages();
  return (stages ?? []).filter((s) => s.course_id !== null).map((s) => ({ value: String(s.course_id), label: s.label }));
}
