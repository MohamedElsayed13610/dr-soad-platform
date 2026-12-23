"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { toast } from "sonner";
import { uploadQuestionImage, useBulkImages } from "@/hooks/use-bank";
import { ApiError } from "@/lib/api";
import { keyPreview } from "@/lib/answer-key";
import type { BankDifficulty } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_IMAGES = 60;
const DIFFICULTIES: { value: BankDifficulty; label: string }[] = [
  { value: "easy", label: "سهل" },
  { value: "medium", label: "متوسط" },
  { value: "hard", label: "صعب" },
];
const box = "rounded-xl border border-[rgb(243_182_198/0.25)] bg-on-dark-tint";

/** "رفع أسئلة بالجملة" (design Admin-Bank, SPEC §5 way 2): images for one lesson + one answer key. */
export function BulkPanel({ lessonId, lessonName, onClose }: { lessonId: number; lessonName: string; onClose: () => void }) {
  const bulk = useBulkImages();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [key, setKey] = useState("");
  const [difficulty, setDifficulty] = useState<BankDifficulty>("medium");
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const previews = useMemo(() => files.slice(0, 3).map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const preview = keyPreview(key, files.length);

  function add(list: FileList | File[]) {
    const images = Array.from(list).filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setFiles((prev) => [...prev, ...images].slice(0, MAX_IMAGES));
    setError(null);
  }

  function onPaste(e: ClipboardEvent) {
    if (e.clipboardData.files.length && (e.target as HTMLElement).tagName !== "INPUT") {
      e.preventDefault();
      add(e.clipboardData.files);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    add(e.dataTransfer.files);
  }

  async function submit() {
    setError(null);
    try {
      const ids: string[] = [];
      for (const [i, file] of files.entries()) {
        setProgress(`بيرفع ${i + 1} من ${files.length}`);
        ids.push(await uploadQuestionImage(file));
      }
      setProgress("بيضيف الأسئلة…");
      const out = await bulk.mutateAsync({ lesson_id: lessonId, difficulty, file_ids: ids, answer_key: key });
      toast.success(`اتضاف ${out.created} سؤال للبنك`);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "مقدرناش نرفع الأسئلة، جرّبي تاني");
    } finally {
      setProgress(null);
    }
  }

  return (
    <section
      aria-label="رفع أسئلة بالجملة"
      onPaste={onPaste}
      className="ds-slide z-10 w-full rounded-[28px] bg-deep p-6 text-on-dark shadow-[0_40px_80px_-30px_rgb(42_12_48/0.7)] lg:absolute lg:left-4 lg:top-4 lg:w-[400px]"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[19px] font-semibold">رفع أسئلة بالجملة</h2>
        <button type="button" onClick={onClose} aria-label="إغلاق" className="flex size-9 items-center justify-center rounded-xl bg-on-dark-tint">
          <X size={17} />
        </button>
      </div>

      <div className="mt-[18px] text-[13px] text-on-dark-accent">1 · الدرس والصعوبة</div>
      <div className="mt-2 flex gap-2">
        <span dir="ltr" className={cn(box, "min-w-0 flex-1 truncate px-3 py-2.5 text-sm")}>
          {lessonName}
        </span>
        <select
          aria-label="الصعوبة"
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as BankDifficulty)}
          className={cn(box, "px-3 py-2.5 text-sm text-on-dark [&>option]:text-text")}
        >
          {DIFFICULTIES.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4 text-[13px] text-on-dark-accent">2 · صور الأسئلة</div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className="mt-2 cursor-pointer rounded-[18px] border-[1.5px] border-dashed border-[rgb(243_182_198/0.5)] p-[18px] text-center text-sm text-on-dark-muted"
      >
        اسحب الصور هنا أو الصقها بـ Ctrl+V
        {files.length ? (
          <>
            <div className="mt-3 flex justify-center gap-1.5">
              {previews.map((u, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- local object URL
                <img key={i} src={u} alt="" className="size-11 rounded-[10px] bg-on-dark-tint object-cover" />
              ))}
              {files.length > 3 ? (
                <span className="flex size-11 items-center justify-center rounded-[10px] bg-accent font-num text-[13px] font-bold text-on-accent">+{files.length - 3}</span>
              ) : null}
            </div>
            <div className="mt-2 text-xs text-on-dark-accent">{files.length} صورة جاهزة</div>
          </>
        ) : null}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && add(e.target.files)} />
      {files.length ? (
        <button type="button" onClick={() => setFiles([])} className="mt-1.5 text-xs text-on-dark-muted underline">
          شيلي الصور
        </button>
      ) : null}

      <div className="mt-4 text-[13px] text-on-dark-accent">3 · مفتاح الإجابة</div>
      <label className="mt-2 block">
        <span className="sr-only">مفتاح الإجابة</span>
        <input
          dir="ltr"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="ABDCA…"
          className="h-[46px] w-full rounded-xl border border-[rgb(243_182_198/0.35)] bg-on-dark-tint px-3.5 font-num text-[17px] tracking-[3px] text-white outline-none placeholder:text-on-dark-muted"
        />
      </label>
      {preview.chips.length ? (
        <div dir="ltr" className="mt-2.5 flex flex-wrap gap-[5px]">
          {preview.chips.slice(0, 24).map((c, i) => (
            <span
              key={i}
              className={cn(
                "flex size-[30px] items-center justify-center rounded-[9px] font-num text-xs",
                c.ok ? "bg-[rgb(126_224_176/0.18)] text-[#9BEBC4]" : "bg-[rgb(255_123_123/0.25)] text-[#FFB1B1]",
              )}
            >
              {c.t}
            </span>
          ))}
        </div>
      ) : null}
      <div className={cn("mt-2 text-xs", preview.ready ? "text-[#9BEBC4]" : "text-[#F7D58A]")}>{preview.state}</div>

      {error ? (
        <p role="alert" className="mt-3 rounded-xl bg-[rgb(255_123_123/0.18)] px-3 py-2 text-sm text-[#FFB1B1]">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={submit}
        disabled={!preview.ready || !!progress}
        className="ds-press mt-[18px] h-12 w-full rounded-[14px] bg-accent text-[15px] font-semibold text-on-accent disabled:opacity-50"
      >
        {progress ?? (files.length ? `ضيفي ${files.length} سؤال للبنك` : "ضيفي الأسئلة للبنك")}
      </button>
    </section>
  );
}
