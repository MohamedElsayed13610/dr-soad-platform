"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useBankImportCommit, useBankImportPreview } from "@/hooks/use-bank";
import { api, ApiError, saveBlob } from "@/lib/api";
import type { CourseTrack } from "@/lib/courses";
import { cn } from "@/lib/utils";

/** SPEC §5 way 3: Excel from the template — preview every row, then add the good ones. */
export function ImportDialog({ track, lessonId, lessonName, onDone }: { track: CourseTrack; lessonId: number | null; lessonName: string | null; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const preview = useBankImportPreview();
  const commit = useBankImportCommit();
  const result = preview.data;

  async function template() {
    try {
      const { blob, filename } = await api.getBlob("/admin/bank/import/template.xlsx");
      saveBlob(blob, filename || "question-bank-template.xlsx");
    } catch {
      toast.error("مقدرناش ننزّل القالب، جرّبي تاني");
    }
  }

  async function add() {
    if (!result) return;
    try {
      const out = await commit.mutateAsync({ track, default_lesson_id: lessonId, rows: result.rows.filter((r) => !r.errors.length).map((r) => r.data) });
      toast.success(`اتضاف ${out.created} سؤال للبنك`);
      onDone();
    } catch {
      // global toast
    }
  }

  return (
    <DialogContent className="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>استيراد Excel</DialogTitle>
        <DialogDescription>
          نزّلي القالب واملي كل سؤال في سطر. عمود الدرس لو فاضي، السؤال هيروح {lessonName ? <bdi dir="ltr">«{lessonName}»</bdi> : "للدرس اللي مختاراه"}.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={template} className="ds-press flex h-11 items-center gap-2 rounded-[14px] border border-border px-4 text-sm text-text">
          <Download size={16} aria-hidden /> تحميل القالب
        </button>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={preview.isPending}
          className="ds-press flex h-11 items-center gap-2 rounded-[14px] bg-primary px-4 text-sm text-primary-fg disabled:opacity-60"
        >
          <FileSpreadsheet size={16} aria-hidden /> {preview.isPending ? "بيقرا الملف…" : "اختاري الملف"}
        </button>
        <input
          ref={input}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) preview.mutate({ file, track, lessonId });
            e.target.value = "";
          }}
        />
      </div>
      {preview.error ? (
        <p role="alert" className="mt-3 rounded-[14px] bg-danger-soft px-3.5 py-2.5 text-sm text-danger-fg">
          {preview.error instanceof ApiError ? preview.error.message : "مقدرناش نقرا الملف. اتأكدي إنه Excel من القالب"}
        </p>
      ) : null}
      {result ? (
        <div className="mt-4">
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-success-soft px-3 py-1 text-success-fg">{result.valid} سؤال سليم</span>
            {result.invalid ? <span className="rounded-full bg-danger-soft px-3 py-1 text-danger-fg">{result.invalid} فيهم أخطاء</span> : null}
          </div>
          <ul className="mt-3 max-h-72 overflow-y-auto rounded-[14px] border border-border">
            {result.rows.map((r) => (
              <li key={r.row} className={cn("flex gap-3 border-b border-border px-3 py-2 text-sm last:border-b-0", r.errors.length && "bg-danger-soft/50")}>
                <span className="w-10 flex-none font-num text-text-muted">{r.row}</span>
                <span className="min-w-0 flex-1">
                  <bdi dir="ltr" className="block truncate">
                    {r.data.question || "—"}
                  </bdi>
                  {r.errors.length ? <span className="block text-xs text-danger-fg">{r.errors.join(" · ")}</span> : null}
                </span>
                <span className="flex-none font-num text-xs text-success-fg">{r.errors.length ? "" : (r.data.correct ?? "").toUpperCase()}</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={add}
            disabled={!result.valid || commit.isPending}
            className="ds-press mt-4 h-12 w-full rounded-[14px] bg-accent text-[15px] font-semibold text-on-accent disabled:opacity-50"
          >
            {commit.isPending ? "بيضيف…" : `ضيفي ${result.valid} سؤال`}
          </button>
        </div>
      ) : null}
    </DialogContent>
  );
}
