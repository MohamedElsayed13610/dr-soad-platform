"use client";

import { ImagePlus, X } from "lucide-react";
import { useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { uploadQuestionImage, useCreateBankQuestion, useUpdateBankQuestion } from "@/hooks/use-bank";
import { ApiError } from "@/lib/api";
import type { BankDifficulty, BankLessons, BankQuestion, BankSource, ChoiceLetter } from "@/lib/types";
import { cn } from "@/lib/utils";

const LETTERS: ChoiceLetter[] = ["A", "B", "C", "D"];
const DIFFICULTIES: { value: BankDifficulty; label: string }[] = [
  { value: "easy", label: "سهل" },
  { value: "medium", label: "متوسط" },
  { value: "hard", label: "صعب" },
];

const input =
  "w-full rounded-[14px] border border-border bg-surface px-3.5 text-[15px] text-text outline-none transition-[border-color,box-shadow] focus:border-accent focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--theme-accent)_15%,transparent)]";

function Label({ children }: { children: ReactNode }) {
  return <span className="text-[13px] text-text-muted">{children}</span>;
}

function Pick<T extends string>({ value, options, onPick, latin }: { value: T; options: { value: T; label: string }[]; onPick: (v: T) => void; latin?: boolean }) {
  return (
    <div className="flex gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onPick(o.value)}
          className={cn(
            "h-11 flex-1 rounded-[14px] border-[1.5px] text-sm transition-colors",
            latin && "font-num font-bold",
            value === o.value ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** New / edit bank question (SPEC §5 way 1). Paste an image with Ctrl+V anywhere in the drawer. */
export function QuestionDialog({ lessons, lessonId, question, onDone }: { lessons: BankLessons; lessonId: number | null; question: BankQuestion | null; onDone: () => void }) {
  const create = useCreateBankQuestion();
  const update = useUpdateBankQuestion();
  const fileInput = useRef<HTMLInputElement>(null);
  const [lesson, setLesson] = useState<number | null>(question?.lesson_id ?? lessonId);
  const [difficulty, setDifficulty] = useState<BankDifficulty>(question?.difficulty ?? "medium");
  const [prompt, setPrompt] = useState(question?.prompt_text ?? "");
  const [image, setImage] = useState<{ id: string; url: string } | null>(
    question?.image_file_id && question.image_url ? { id: question.image_file_id, url: question.image_url } : null,
  );
  const [uploading, setUploading] = useState(false);
  const [choices, setChoices] = useState<Record<ChoiceLetter, string>>(() => {
    const out = { A: "", B: "", C: "", D: "" };
    for (const c of question?.choices ?? []) out[c.label] = c.text;
    return out;
  });
  const [correct, setCorrect] = useState<ChoiceLetter>(question?.correct_label ?? "A");
  const [source, setSource] = useState<BankSource>(question?.source_kind ?? "basic");
  const [sourceLabel, setSourceLabel] = useState(question?.source_label ?? "");
  const [sourceNumber, setSourceNumber] = useState(question?.source_number ? String(question.source_number) : "");
  const [explanation, setExplanation] = useState(question?.explanation_text ?? "");
  const pending = create.isPending || update.isPending;
  const error = (create.error ?? update.error) as ApiError | null;

  async function takeImage(file: File | undefined) {
    if (!file || !file.type.startsWith("image/")) return;
    setUploading(true);
    try {
      const id = await uploadQuestionImage(file);
      setImage({ id, url: URL.createObjectURL(file) });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "مقدرناش نرفع الصورة، جرّبي تاني");
    } finally {
      setUploading(false);
    }
  }

  function onPaste(e: ClipboardEvent) {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (file) {
      e.preventDefault();
      void takeImage(file);
    }
  }

  async function save() {
    if (!lesson) {
      toast.error("اختاري الدرس");
      return;
    }
    const body = {
      lesson_id: lesson,
      prompt_text: prompt.trim(),
      image_file_id: image?.id ?? null,
      difficulty,
      explanation_text: explanation.trim(),
      source_kind: source,
      source_label: source === "real_exam" ? sourceLabel.trim() : "",
      source_number: source === "real_exam" && sourceNumber ? Number(sourceNumber) : null,
      choices: LETTERS.map((label) => ({ label, text: choices[label].trim() })),
      correct_label: correct,
    };
    try {
      if (question) await update.mutateAsync({ id: question.id, body });
      else await create.mutateAsync(body);
      toast.success(question ? "اتحفظ السؤال" : "اتضاف السؤال للبنك");
      onDone();
    } catch {
      // shown below (silent mutations)
    }
  }

  const allLessons = lessons.courses.flatMap((c) => c.lessons.map((l) => ({ ...l, course: c.title })));

  return (
    <DialogContent side="end" onPaste={onPaste}>
      <DialogHeader>
        <DialogTitle>{question ? "تعديل السؤال" : "سؤال جديد"}</DialogTitle>
        <DialogDescription>الصقي صورة السؤال بـ Ctrl+V، أو اكتبيه هو واختياراته.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <Label>الدرس</Label>
          <select className={cn(input, "h-11")} value={lesson ?? ""} onChange={(e) => setLesson(Number(e.target.value) || null)}>
            <option value="">اختاري الدرس</option>
            {allLessons.map((l) => (
              <option key={l.id} value={l.id}>
                {lessons.courses.length > 1 ? `${l.course} · ` : ""}
                {l.title}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1.5">
          <Label>الصعوبة</Label>
          <Pick value={difficulty} options={DIFFICULTIES} onPick={setDifficulty} />
        </div>
        <label className="flex flex-col gap-1.5">
          <Label>نص السؤال</Label>
          <textarea dir="ltr" rows={3} maxLength={5000} value={prompt} onChange={(e) => setPrompt(e.target.value)} className={cn(input, "py-2.5 font-num")} />
        </label>
        <div className="flex flex-col gap-1.5">
          <Label>صورة السؤال</Label>
          {image ? (
            <div className="relative flex h-40 items-center justify-center rounded-[14px] border border-paper-line bg-paper p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview or signed URL */}
              <img src={image.url} alt="صورة السؤال" className="max-h-full max-w-full object-contain" />
              <button type="button" onClick={() => setImage(null)} aria-label="شيلي الصورة" className="absolute left-2 top-2 flex size-8 items-center justify-center rounded-lg bg-danger-soft text-danger-fg">
                <X size={15} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={uploading}
              className="flex h-24 flex-col items-center justify-center gap-1 rounded-[14px] border-[1.5px] border-dashed border-border text-[13px] text-text-muted hover:border-accent"
            >
              <ImagePlus size={20} aria-hidden />
              {uploading ? "بيرفع…" : "الصقيها بـ Ctrl+V أو دوسي هنا"}
            </button>
          )}
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => void takeImage(e.target.files?.[0])} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>الاختيارات {image ? "(اختياري مع الصورة)" : ""}</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            {LETTERS.map((l) => (
              <label key={l} className="flex items-center gap-2">
                <span className="w-5 font-num text-sm font-bold">{l}</span>
                <input dir="ltr" maxLength={2000} value={choices[l]} onChange={(e) => setChoices((c) => ({ ...c, [l]: e.target.value }))} className={cn(input, "h-11 font-num")} />
              </label>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>الإجابة الصحيحة</Label>
          <Pick value={correct} options={LETTERS.map((l) => ({ value: l, label: l }))} onPick={setCorrect} latin />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>المصدر</Label>
          <Pick value={source} options={[{ value: "basic" as BankSource, label: "بيزكس" }, { value: "real_exam" as BankSource, label: "امتحان حقيقي" }]} onPick={setSource} />
          {source === "real_exam" ? (
            <div className="mt-1 grid grid-cols-[1fr_110px] gap-2">
              <input aria-label="اسم الامتحان" placeholder="EST يناير 2025" maxLength={120} value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} className={cn(input, "h-11")} />
              <input aria-label="رقم السؤال" placeholder="رقم السؤال" inputMode="numeric" value={sourceNumber} onChange={(e) => setSourceNumber(e.target.value.replace(/\D/g, "").slice(0, 3))} className={cn(input, "h-11 font-num")} />
            </div>
          ) : null}
        </div>
        <label className="flex flex-col gap-1.5">
          <Label>الشرح (بيظهر للطالب بعد الامتحان)</Label>
          <textarea rows={2} maxLength={5000} value={explanation} onChange={(e) => setExplanation(e.target.value)} className={cn(input, "py-2.5")} />
        </label>
        {error ? (
          <p role="alert" className="rounded-[14px] bg-danger-soft px-3.5 py-2.5 text-sm text-danger-fg">
            {error.message}
          </p>
        ) : null}
        <button type="button" onClick={save} disabled={pending || uploading} className="ds-press h-12 rounded-[14px] bg-accent text-[15px] font-semibold text-on-accent disabled:opacity-60">
          {pending ? "بيتحفظ…" : question ? "احفظ التعديل" : "ضيفي السؤال"}
        </button>
      </div>
    </DialogContent>
  );
}
