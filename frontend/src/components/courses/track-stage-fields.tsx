"use client";

import { Label } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STAGE_LABEL, STAGES, TRACK_LABEL, TRACKS, type CourseStage, type CourseTrack } from "@/lib/courses";

/** Track (EST/SAT) + stage (Basics/Advanced) pickers for the course forms. Radix Select's `name`
 * renders a hidden native <select>, so FormData.get("track") / ("stage") work on submit. */
export function TrackStageFields({ track = "est", stage = "basics" }: { track?: CourseTrack; stage?: CourseStage }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="flex flex-col gap-1.5">
        <Label>المسار</Label>
        <Select name="track" defaultValue={track}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {TRACKS.map((t) => <SelectItem key={t} value={t}><span dir="ltr">{TRACK_LABEL[t]}</span></SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label>المرحلة</Label>
        <Select name="stage" defaultValue={stage}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {STAGES.map((s) => <SelectItem key={s} value={s}>{STAGE_LABEL[s]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
