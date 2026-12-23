"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Search, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useZoomMatch, useZoomRecordings } from "@/hooks/use-zoom";
import { ApiError } from "@/lib/api";
import { formatCairo } from "@/lib/cairo-time";
import { fileSize, isZoomLink, linkCounts, type VideoChoice } from "@/lib/lesson-video";
import { clock } from "@/lib/lessons";
import type { AdminLesson, ZoomRecording } from "@/lib/types";

export const UNTRACKED_WARNING = "الفيديو ده مش هيتحسبله مشاهدة ولا نقط";

/** The field's starting value: a linked recording stays as it is unless she changes it. */
export function initialVideoChoice(lesson?: AdminLesson): VideoChoice {
  if (lesson?.video?.source === "zoom") return { mode: "keep" };
  return { mode: "url", url: lesson?.recording_url ?? "" };
}

interface Shown {
  topic: string;
  meta: string;
}

function recordingMeta(r: { start_time?: string | null; duration_s: number | null; size_bytes: number | null }): string {
  return [r.start_time ? formatCairo(r.start_time) : null, r.duration_s ? clock(r.duration_s) : null, r.size_bytes ? fileSize(r.size_bytes) : null]
    .filter(Boolean)
    .join(" · ");
}

/**
 * «فيديو الدرس» (brief R2.3): pick one of the teacher's Zoom cloud recordings, or paste a link. A
 * pasted Zoom link is matched to its recording through the API; any other link is kept as is, and
 * the form says when its watch can't count (R2.16).
 */
export function LessonVideoField({ lesson, value, onChange }: { lesson?: AdminLesson; value: VideoChoice; onChange: (v: VideoChoice) => void }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [picked, setPicked] = useState<Shown | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const match = useZoomMatch();

  function pick(rec: ZoomRecording) {
    setPicked({ topic: rec.topic, meta: recordingMeta(rec) });
    setNote(null);
    onChange({ mode: "zoom", pick: { meeting_uuid: rec.meeting_uuid, file_id: rec.file_id } });
  }

  async function tryMatch(url: string) {
    if (!isZoomLink(url) || match.isPending) return;
    setNote(null);
    try {
      pick(await match.mutateAsync(url.trim()));
    } catch (err) {
      setNote(
        err instanceof ApiError && err.code === "ZOOM_NO_MATCH"
          ? "ملقيناش التسجيل ده في Zoom. هيفضل لينك ويفتح في صفحة جديدة."
          : err instanceof ApiError ? err.message : "مش قادرين نوصل لـ Zoom دلوقتي.",
      );
    }
  }

  const linked = value.mode === "keep" || value.mode === "zoom";
  const shown: Shown | null = value.mode === "zoom"
    ? picked
    : value.mode === "keep" && lesson?.video
      ? { topic: lesson.video.zoom_topic || lesson.title, meta: recordingMeta({ duration_s: lesson.video.duration_s, size_bytes: lesson.video.size_bytes }) }
      : null;
  const url = value.mode === "url" ? value.url : "";
  const counts = linkCounts(url);

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={linked ? undefined : "recording_url"}>فيديو الدرس</Label>

      {linked ? (
        <div className="flex items-start gap-3 rounded-[16px] border border-border bg-surface-2 p-3">
          <span aria-hidden className="grid size-10 flex-none place-items-center rounded-xl bg-primary-soft text-primary"><Video size={18} /></span>
          <div className="min-w-0 flex-1">
            <div dir="ltr" className="truncate text-right text-body-sm font-semibold">{shown?.topic ?? "تسجيل Zoom"}</div>
            {shown?.meta ? <div className="text-caption text-text-muted">{shown.meta}</div> : null}
            {value.mode === "keep" && lesson?.video?.missing ? (
              <div className="mt-1 flex items-center gap-1 text-caption font-semibold text-danger-fg"><AlertTriangle size={13} aria-hidden /> التسجيل اتمسح من Zoom</div>
            ) : null}
          </div>
          <div className="flex flex-none gap-1">
            <Button type="button" size="sm" variant="secondary" onClick={() => setPickerOpen(true)}>غيّري</Button>
            <Button type="button" size="icon" variant="ghost" aria-label="شيلي التسجيل" onClick={() => onChange({ mode: "url", url: "" })}><X size={16} /></Button>
          </div>
        </div>
      ) : (
        <>
          <Button type="button" variant="secondary" className="self-start" onClick={() => setPickerOpen(true)}>
            <Video size={16} /> اختاري تسجيل من Zoom
          </Button>
          <p className="text-caption text-text-muted">أو حطي لينك Zoom أو YouTube أو Drive:</p>
          <Input
            id="recording_url"
            dir="ltr"
            placeholder="https://"
            value={url}
            onChange={(e) => { setNote(null); onChange({ mode: "url", url: e.target.value }); }}
            onBlur={(e) => void tryMatch(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text");
              if (isZoomLink(pasted)) window.setTimeout(() => void tryMatch(pasted), 0);
            }}
          />
          {match.isPending ? <p className="text-caption text-text-muted" role="status">بندوّر على التسجيل في Zoom…</p> : null}
          {note ? <p className="text-caption text-text-muted" role="status">{note}</p> : null}
          {counts === "no" ? (
            <p className="flex items-center gap-1.5 text-caption font-semibold text-warning-fg"><AlertTriangle size={14} aria-hidden /> {UNTRACKED_WARNING}</p>
          ) : null}
        </>
      )}

      <ZoomRecordingPicker open={pickerOpen} onOpenChange={setPickerOpen} onPick={(rec) => { pick(rec); setPickerOpen(false); }} />
    </div>
  );
}

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** «اختاري تسجيل من Zoom»: the teacher's recent cloud recordings, with search and dates. */
function ZoomRecordingPicker({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; onPick: (rec: ZoomRecording) => void }) {
  const [range, setRange] = useState(() => {
    const to = new Date();
    const from = new Date(to);
    from.setDate(from.getDate() - 30);
    return { from: isoDay(from), to: isoDay(to) };
  });
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const id = window.setTimeout(() => setQ(typed), 400);
    return () => window.clearTimeout(id);
  }, [typed]);

  const recordings = useZoomRecordings({ ...range, q }, open);
  const err = recordings.error;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader><DialogTitle>اختاري تسجيل من Zoom</DialogTitle></DialogHeader>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-[200px] flex-[2_1_200px] flex-col gap-1.5">
            <Label htmlFor="zoom-q">دوّري باسم الحصة</Label>
            <div className="relative">
              <Search size={15} aria-hidden className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-subtle" />
              <Input id="zoom-q" dir="ltr" className="ps-9" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={100} />
            </div>
          </div>
          <div className="flex flex-[1_1_140px] flex-col gap-1.5">
            <Label htmlFor="zoom-from">من</Label>
            <Input id="zoom-from" type="date" dir="ltr" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
          </div>
          <div className="flex flex-[1_1_140px] flex-col gap-1.5">
            <Label htmlFor="zoom-to">لحد</Label>
            <Input id="zoom-to" type="date" dir="ltr" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
          </div>
        </div>

        <div className="mt-4 flex max-h-[50vh] flex-col gap-2 overflow-y-auto" aria-busy={recordings.isFetching}>
          {err ? (
            <div className="flex flex-col items-start gap-2 rounded-[16px] bg-surface-2 p-4 text-body-sm">
              <p>{err instanceof ApiError ? err.message : "مش قادرين نوصل لـ Zoom دلوقتي."}</p>
              {!(err instanceof ApiError && err.code === "ZOOM_NOT_CONFIGURED") ? (
                <Button type="button" size="sm" variant="secondary" onClick={() => recordings.refetch()}>جرّبي تاني</Button>
              ) : null}
            </div>
          ) : recordings.isLoading ? (
            [1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-[16px]" />)
          ) : (recordings.data?.length ?? 0) === 0 ? (
            <p className="rounded-[16px] bg-surface-2 p-4 text-body-sm text-text-muted">مفيش تسجيلات في الفترة دي.</p>
          ) : (
            recordings.data?.map((rec) => (
              <button
                key={`${rec.meeting_uuid}/${rec.file_id}`}
                type="button"
                onClick={() => onPick(rec)}
                className="flex min-h-14 items-center gap-3 rounded-[16px] border border-border px-3 py-2 text-start transition-colors hover:bg-surface-2"
              >
                <Video size={18} aria-hidden className="flex-none text-primary" />
                <span className="min-w-0 flex-1">
                  <span dir="ltr" className="block truncate text-right text-body-sm font-semibold">{rec.topic}</span>
                  <span className="block text-caption text-text-muted">{recordingMeta(rec)}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
