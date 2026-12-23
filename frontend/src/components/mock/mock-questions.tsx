"use client";

import { Check, Trash2, UploadCloud } from "lucide-react";
import { useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { useBankLessons } from "@/hooks/use-bank";
import { useApplyAnswerKey, useDeleteQuestion, useSaveMockToBank, useTagLessons, useUploadQuestionImages } from "@/hooks/use-exams";
import { keyPreview } from "@/lib/answer-key";
import { ApiError } from "@/lib/api";
import { compressImageToWebp } from "@/lib/image-compress";
import { currentKey, naturalCompare, rangeError, readiness, tagRanges } from "@/lib/mock";
import type { AdminExamDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

const BATCH = 10;
const field =
  "h-[42px] rounded-[12px] border border-border bg-surface px-3 text-[15px] text-text outline-none focus:border-accent";
// Lesson colours for the 50-cell strip (identity only; every cell also has its number and a title tooltip).
const LESSON_TONES = ["bg-accent", "bg-[#7C5CFF]", "bg-[#2FB572]", "bg-[#E9A23B]", "bg-[#3B82F6]", "bg-[#C2410C]", "bg-[#0E9F9A]", "bg-[#9B2C22]"];

function Card({ n, title, done, children }: { n: number; title: string; done?: boolean; children: ReactNode }) {
  return (
    <section className="rounded-[22px] border border-border bg-surface p-5" aria-label={title}>
      <h2 className="flex items-center gap-2.5 text-[17px] font-semibold">
        <span className={cn("flex size-7 items-center justify-center rounded-full font-num text-sm", done ? "bg-success-soft text-success-fg" : "bg-primary-soft text-text")}>
          {done ? <Check size={15} aria-label="خلصت" /> : n}
        </span>
        {title}
      </h2>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

/** Step 2 of a mock: the real exam's images (or PDF pages), the key, a lesson per question, the bank. */
export function MockQuestions({ exam, size, onNext }: { exam: AdminExamDetail; size: number; onNext: () => void }) {
  const questions = [...exam.questions].sort((a, b) => a.position - b.position);
  const state = readiness(questions, size);
  const locked = exam.has_attempts;

  return (
    <div className="mt-[22px] flex flex-wrap items-start gap-5">
      <div className="flex min-w-0 flex-[1_1_600px] flex-col gap-4">
        {locked ? (
          <p className="rounded-[18px] bg-warning-soft px-4 py-3 text-sm text-warning-fg">
            الطلبة بدأوا الموك، فالصور والمفتاح اتقفلوا. لسه تقدري تغيّري دروس الأسئلة وتحفظيها في البنك.
          </p>
        ) : null}
        <Images exam={exam} size={size} locked={locked} />
        <AnswerKey exam={exam} locked={locked} />
        <Lessons exam={exam} />
        <SaveToBank exam={exam} keyDone={state.keyDone} />
      </div>

      <aside className="relative min-w-[280px] flex-[0_1_320px] overflow-hidden rounded-[28px] bg-deep p-6 text-on-dark lg:sticky lg:top-4" aria-label="حالة الموك">
        <div aria-hidden className="pointer-events-none absolute -left-[90px] -top-[90px] size-[260px] rounded-full bg-accent opacity-25 blur-[60px]" />
        <div className="relative">
          <div className="text-[13px] text-on-dark-accent">حالة الموك</div>
          <ul className="mt-3 flex flex-col gap-2.5 text-sm">
            <Status ok={state.full} label="الصور" value={`${state.images} / ${size}`} />
            <Status ok={state.keyDone} label="المفتاح" value={`${state.keyed} / ${state.images || size}`} />
            <Status ok={state.images > 0 && state.tagged === state.images} label="الدروس" value={`${state.tagged} / ${state.images || size}`} soft />
            <Status ok={state.images > 0 && state.inBank === state.images} label="في البنك" value={`${state.inBank}`} soft />
          </ul>
          <p className="mt-3 text-xs text-on-dark-muted">الدروس والبنك اختياريين، بس من غيرهم التقرير وتحليلاتي مش هيعرفوا كل سؤال تبع أنهي درس.</p>
          <button
            type="button"
            onClick={onNext}
            disabled={!state.full || !state.keyDone}
            className="ds-press mt-[18px] h-[50px] w-full rounded-2xl bg-accent text-base font-semibold text-on-accent disabled:opacity-50"
          >
            التالي: الميعاد والنشر
          </button>
          {!state.full || !state.keyDone ? (
            <p className="mt-2 text-center text-xs text-on-dark-muted">محتاجين الـ {size} صورة والمفتاح الأول</p>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function Status({ ok, label, value, soft }: { ok: boolean; label: string; value: string; soft?: boolean }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className={cn("flex size-6 items-center justify-center rounded-full", ok ? "bg-[rgb(126_224_176/0.2)] text-[#9BEBC4]" : "bg-on-dark-tint text-on-dark-muted")}>
        {ok ? <Check size={14} aria-hidden /> : <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      </span>
      <span className="flex-1">{label}{soft ? <span className="text-on-dark-muted"> (اختياري)</span> : null}</span>
      <span className="font-num" dir="ltr">{value}</span>
    </li>
  );
}

// ----------------------------------------------------------------------------------- images ----

function Images({ exam, size, locked }: { exam: AdminExamDetail; size: number; locked: boolean }) {
  const upload = useUploadQuestionImages(exam.id);
  const remove = useDeleteQuestion(exam.id);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const questions = [...exam.questions].sort((a, b) => a.position - b.position);
  const room = size - questions.length;

  async function add(list: FileList | File[]) {
    if (locked || progress) return;
    const picked = Array.from(list);
    const pdfs = picked.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    let images = picked.filter((f) => f.type.startsWith("image/")).sort((a, b) => naturalCompare(a.name, b.name));
    try {
      if (pdfs.length) {
        const { pdfToImages } = await import("@/lib/pdf-pages");
        for (const pdf of pdfs) {
          images = images.concat(await pdfToImages(pdf, (done, total) => setProgress(`بيقرا صفحات الـ PDF ${done} من ${total}`)));
        }
      }
      if (!images.length) {
        toast.error("اختاري صور أو ملف PDF");
        return;
      }
      if (images.length > room) {
        toast.warning(`الموك ناقصه ${room} سؤال بس، فهنرفع أول ${room}`);
        images = images.slice(0, room);
      }
      let done = 0;
      for (let i = 0; i < images.length; i += BATCH) {
        const batch = await Promise.all(images.slice(i, i + BATCH).map((f) => compressImageToWebp(f).catch(() => f)));
        setProgress(`بيرفع ${done + 1}–${done + batch.length} من ${images.length}`);
        await upload.mutateAsync({ files: batch, topic: "General", difficulty: "medium", points: 1 });
        done += batch.length;
      }
      toast.success(`اترفع ${done} سؤال`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "مقدرناش نرفع الصور، جرّبي تاني");
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    void add(e.dataTransfer.files);
  };
  const onPaste = (e: ClipboardEvent) => {
    if (e.clipboardData.files.length) {
      e.preventDefault();
      void add(e.clipboardData.files);
    }
  };

  return (
    <Card n={1} title="صور الأسئلة" done={questions.length === size}>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-primary-soft" role="progressbar" aria-valuenow={questions.length} aria-valuemin={0} aria-valuemax={size} aria-label="الصور">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(questions.length / size) * 100}%` }} />
        </div>
        <span className="font-num text-sm" dir="ltr">{questions.length} / {size}</span>
      </div>

      {!locked && room > 0 ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          onPaste={onPaste}
          aria-busy={!!progress}
          className="flex cursor-pointer flex-col items-center gap-1.5 rounded-[18px] border-[1.5px] border-dashed border-accent/40 bg-accent-wash px-4 py-6 text-center text-sm text-text-muted"
        >
          <UploadCloud size={22} aria-hidden className="text-accent" />
          {progress ?? (
            <>
              <span className="text-text">اسحبي صور الأسئلة أو ملف PDF هنا، أو الصقيها بـ Ctrl+V</span>
              <span className="text-xs">بالترتيب حسب اسم الملف (q1، q2 … q10) · كل صفحة PDF بتبقى سؤال</span>
            </>
          )}
        </div>
      ) : null}
      <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => e.target.files && add(e.target.files)} />

      {questions.length ? (
        <ol className="mt-3.5 grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(96px,1fr))]">
          {questions.map((q) => (
            <li key={q.id} className="group relative overflow-hidden rounded-[14px] border border-border bg-paper-sheet">
              {q.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                <img src={q.image_url} alt={`سؤال ${q.position}`} loading="lazy" className="h-[72px] w-full bg-white object-contain" />
              ) : (
                <div dir="ltr" className="h-[72px] overflow-hidden p-1.5 text-xs text-paper-ink">{q.prompt_text}</div>
              )}
              <span className="absolute start-1 top-1 rounded-md bg-deep/85 px-1.5 font-num text-xs text-on-dark">{q.position}</span>
              {!locked ? (
                <button
                  type="button"
                  onClick={() => remove.mutate(q.id)}
                  aria-label={`امسحي سؤال ${q.position}`}
                  className="absolute end-1 top-1 flex size-6 items-center justify-center rounded-md bg-surface/90 text-danger-fg opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"
                >
                  <Trash2 size={13} />
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </Card>
  );
}

// -------------------------------------------------------------------------------------- key ----

function AnswerKey({ exam, locked }: { exam: AdminExamDetail; locked: boolean }) {
  const apply = useApplyAnswerKey(exam.id);
  const saved = currentKey(exam.questions);
  const [key, setKey] = useState<string | null>(null);
  const value = key ?? saved;
  const preview = keyPreview(value, exam.questions.length);
  const dirty = key !== null && key !== saved;

  async function save() {
    try {
      await apply.mutateAsync({ answers: value, publish: false });
      setKey(null);
      toast.success("اتحفظ المفتاح");
    } catch {
      // toast shown globally
    }
  }

  return (
    <Card n={2} title="مفتاح الإجابة" done={!dirty && exam.questions.length > 0 && saved.length === exam.questions.length}>
      <label className="block">
        <span className="sr-only">مفتاح الإجابة</span>
        <input
          dir="ltr"
          value={value}
          disabled={locked}
          onChange={(e) => setKey(e.target.value)}
          placeholder="ABDCA… أو 1-A 2-B"
          className="h-[48px] w-full rounded-[14px] border border-border bg-surface px-3.5 font-num text-[17px] tracking-[3px] outline-none focus:border-accent disabled:opacity-60"
        />
      </label>
      {preview.chips.length ? (
        <div dir="ltr" className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(30px,1fr))] gap-[5px]">
          {preview.chips.map((c, i) => (
            <span
              key={i}
              title={`س ${i + 1}`}
              className={cn("flex h-[30px] items-center justify-center rounded-[9px] font-num text-xs", c.ok ? "bg-success-soft text-success-fg" : "bg-danger-soft text-danger-fg")}
            >
              {c.t}
            </span>
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className={cn("text-[13px]", preview.ready ? "text-success-fg" : "text-text-muted")}>{preview.state.replace("الصور", "الأسئلة")}</span>
        {!locked ? (
          <button
            type="button"
            onClick={save}
            disabled={!preview.ready || !dirty || apply.isPending}
            className="ds-press h-10 rounded-[12px] bg-primary px-4 text-sm font-semibold text-primary-fg disabled:opacity-50"
          >
            {apply.isPending ? "بيتحفظ…" : "احفظي المفتاح"}
          </button>
        ) : null}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------- lessons ----

function Lessons({ exam }: { exam: AdminExamDetail }) {
  const lessons = useBankLessons("est");
  const tag = useTagLessons(exam.id);
  const count = exam.questions.length;
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState("");
  const [lessonId, setLessonId] = useState("");
  const all = (lessons.data?.courses ?? []).flatMap((c) => c.lessons);
  const name = (id: number | null) => (id ? all.find((l) => l.id === id)?.title ?? `#${id}` : "من غير درس");
  const tone = (id: number | null) => {
    const i = all.findIndex((l) => l.id === id);
    return i < 0 ? "bg-border" : LESSON_TONES[i % LESSON_TONES.length];
  };
  const err = rangeError(Number(from), Number(to || from), count);
  const ranges = tagRanges(exam.questions);

  async function submit() {
    if (err || !lessonId) return;
    const toPos = Number(to || from);
    try {
      await tag.mutateAsync([{ from_position: Number(from), to_position: toPos, lesson_id: lessonId === "none" ? null : Number(lessonId) }]);
      setFrom(String(Math.min(count, toPos + 1)));
      setTo("");
    } catch {
      // toast shown globally
    }
  }

  return (
    <Card n={3} title="درس كل سؤال" done={count > 0 && exam.questions.every((q) => q.lesson_id)}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[13px] text-text-muted">
          من سؤال
          <input inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, "").slice(0, 3))} className={cn(field, "w-20 font-num")} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-text-muted">
          لحد سؤال
          <input inputMode="numeric" value={to} placeholder={from} onChange={(e) => setTo(e.target.value.replace(/\D/g, "").slice(0, 3))} className={cn(field, "w-20 font-num")} />
        </label>
        <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-[13px] text-text-muted">
          الدرس
          <select value={lessonId} onChange={(e) => setLessonId(e.target.value)} className={field}>
            <option value="">اختاري الدرس</option>
            {(lessons.data?.courses ?? []).map((c) => (
              <optgroup key={c.id} label={c.title}>
                {c.lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </optgroup>
            ))}
            <option value="none">من غير درس</option>
          </select>
        </label>
        <button
          type="button"
          onClick={submit}
          disabled={!!err || !lessonId || tag.isPending}
          className="ds-press h-[42px] rounded-[12px] bg-primary px-4 text-sm font-semibold text-primary-fg disabled:opacity-50"
        >
          حطّي الدرس
        </button>
      </div>
      {count && err && (from || to) ? <p className="mt-1.5 text-xs text-danger-fg">{err}</p> : null}
      {!count ? <p className="mt-2 text-[13px] text-text-muted">ارفعي الصور الأول.</p> : null}

      {count ? (
        <>
          <ol dir="ltr" className="mt-3.5 grid grid-cols-[repeat(auto-fill,minmax(26px,1fr))] gap-1" aria-label="درس كل سؤال">
            {exam.questions
              .slice()
              .sort((a, b) => a.position - b.position)
              .map((q) => (
                <li
                  key={q.id}
                  title={`س ${q.position} · ${name(q.lesson_id)}`}
                  className={cn("flex h-[26px] items-center justify-center rounded-md font-num text-xs", q.lesson_id ? cn(tone(q.lesson_id), "text-white") : "border border-dashed border-border-strong text-text-muted")}
                >
                  {q.position}
                </li>
              ))}
          </ol>
          <ul className="mt-3 flex flex-col gap-1.5 text-sm">
            {ranges.map((r) => (
              <li key={r.from_position} className="flex items-center gap-2">
                <span aria-hidden className={cn("size-2.5 flex-none rounded-full", r.lesson_id ? tone(r.lesson_id) : "border border-dashed border-border-strong")} />
                <span className="font-num text-text-muted" dir="ltr">
                  {r.from_position === r.to_position ? `Q${r.from_position}` : `Q${r.from_position}–Q${r.to_position}`}
                </span>
                <bdi dir="ltr" className={r.lesson_id ? "" : "text-text-muted"}>{name(r.lesson_id)}</bdi>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Card>
  );
}

// ------------------------------------------------------------------------------------- bank ----

function SaveToBank({ exam, keyDone }: { exam: AdminExamDetail; keyDone: boolean }) {
  const save = useSaveMockToBank(exam.id);
  const tagged = exam.questions.filter((q) => q.lesson_id).length;
  const inBank = exam.questions.filter((q) => q.bank_question_id).length;
  const waiting = exam.questions.filter((q) => q.lesson_id && !q.bank_question_id).length;

  async function submit() {
    try {
      const out = await save.mutateAsync();
      const skipped = out.without_lesson.length ? ` · ${out.without_lesson.length} من غير درس متحفظوش` : "";
      toast.success(`اتحفظ ${out.saved} سؤال في البنك${skipped}`);
    } catch {
      // toast shown globally
    }
  }

  return (
    <Card n={4} title="احفظ في البنك (اختياري)" done={inBank > 0 && waiting === 0}>
      <p className="text-sm text-text-muted">
        كل سؤال ليه درس بيتحفظ في البنك كـ «امتحان حقيقي» باسم المصدر ورقمه، فتقدري تستخدميه في الكويزات، ولو الطالب غلط فيه بيروح «أخطائي».
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px]">
          <span className="font-num">{tagged}</span> سؤال ليه درس · <span className="font-num">{inBank}</span> في البنك
        </span>
        <button
          type="button"
          onClick={submit}
          disabled={!keyDone || waiting === 0 || save.isPending}
          className="ds-press h-10 rounded-[12px] bg-primary px-4 text-sm font-semibold text-primary-fg disabled:opacity-50"
        >
          {save.isPending ? "بيتحفظ…" : waiting ? `احفظي ${waiting} سؤال في البنك` : "كله في البنك"}
        </button>
      </div>
      {!keyDone ? <p className="mt-1.5 text-xs text-text-muted">محتاجين المفتاح الأول.</p> : null}
    </Card>
  );
}
