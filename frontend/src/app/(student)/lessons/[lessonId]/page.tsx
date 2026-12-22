"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Download, FileQuestion, FileText, Link2, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { MovingWatermark } from "@/components/lesson/moving-watermark";
import { useMe } from "@/hooks/use-auth";
import { useMyCourseDetail, useMyLessonDetail, useUpdateLessonProgress } from "@/hooks/use-my-courses";
import { ApiError } from "@/lib/api";
import { courseOutline, lessonMeta, remainingLabel, type Outline } from "@/lib/lessons";
import { safeHref } from "@/lib/safe-url";
import type { LessonDetail, StudentMaterial } from "@/lib/types";
import { cn } from "@/lib/utils";

// Not found / unauthorized both render this same card, on purpose: the backend returns the same
// 404 for "this lesson doesn't exist", "you don't have access to it", and "it belongs to a
// different course than the one you have access to" -- never confirming which, so a student can't
// probe for the existence of a lesson they can't see (same discipline as the exam runner).
function LessonNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-[24px] border border-border bg-surface-2 px-6 py-14 text-center">
      <FileQuestion size={28} className="text-text-muted" />
      <h2 className="text-h3">الدرس ده مش موجود أو مش متاح ليك</h2>
      <p className="text-body-sm text-text-muted">اتأكد إن اللينك صح، أو ارجع لقايمة الدروس.</p>
      <Button asChild className="mt-2"><Link href="/lessons">الدروس</Link></Button>
    </div>
  );
}

/** SPEC §13 / design Student-Lessons. */
export default function LessonPlayerPage() {
  const params = useParams<{ lessonId: string }>();
  const lessonId = Number(params.lessonId);

  const lesson = useMyLessonDetail(lessonId);
  // The lesson says which stage it belongs to; its outline comes from there (SPEC §16 D1: no course in the URL).
  const courseId = lesson.data?.course_id ?? null;
  const course = useMyCourseDetail(courseId);

  if (lesson.isLoading || course.isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-14 w-80" />
        <div className="flex flex-wrap gap-5">
          <Skeleton className="h-[420px] flex-[0_1_330px] rounded-[28px]" />
          <Skeleton className="aspect-video min-w-0 flex-[1_1_600px] rounded-[30px]" />
        </div>
      </div>
    );
  }
  // The backend checks access through the lesson's own course (never the URL's), so a course id in
  // the URL that doesn't match is treated as not found, not as an error.
  const err = lesson.error ?? course.error;
  if (err instanceof ApiError && err.status !== 404) return <ErrorState message={err.message} onRetry={() => { lesson.refetch(); course.refetch(); }} />;
  if (err || !lesson.data || !course.data || lesson.data.course_id !== course.data.course.id) return <LessonNotFound />;

  const outline = courseOutline(course.data.sections, lessonId);
  return <LessonScreen lesson={lesson.data} outline={outline} courseTitle={course.data.course.title} />;
}

function LessonScreen({ lesson, outline, courseTitle }: { lesson: LessonDetail; outline: Outline; courseTitle: string }) {
  const router = useRouter();
  const { data: me } = useMe();
  const progress = useUpdateLessonProgress(lesson.id, lesson.course_id);
  const watermark = [me?.student_code, me?.full_name].filter(Boolean).join(" · ");

  async function finish() {
    try {
      await progress.mutateAsync(true);
      toast.success("برافو! الدرس اتعلّم إنه خلص");
    } catch {
      // shown globally
    }
  }

  return (
    <div>
      <header className="flex flex-wrap items-end gap-[18px]">
        <div className="min-w-[min(100%,260px)] flex-[1_1_260px]">
          <div className="text-sm font-semibold text-accent">الدروس · <bdi>{courseTitle}</bdi></div>
          <h1 className="mt-1 text-[26px] font-bold sm:text-[32px]">خلّصت {outline.completed} من {outline.total} درس</h1>
        </div>
        <div className="min-w-[220px] flex-[0_1_320px]">
          <div className="h-3 rounded-xl bg-primary-soft" role="progressbar" aria-valuenow={outline.percent} aria-valuemin={0} aria-valuemax={100} aria-label="تقدّمك في الدروس">
            <div className="h-3 rounded-xl bg-accent transition-[width] duration-500" style={{ width: `${outline.percent}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-xs text-text-muted">
            <span className="font-num">{outline.percent}%</span>
            <span>{remainingLabel(outline.remainingMinutes)}</span>
          </div>
        </div>
      </header>

      <div className="mt-5 flex flex-wrap items-start gap-5">
        <aside className="order-2 min-w-[min(100%,280px)] flex-[1_1_330px] rounded-[28px] border border-border bg-surface p-3.5 lg:order-none lg:flex-[0_1_330px]" aria-label="دروس المرحلة">
          {outline.sections.map((sec) => (
            <div key={sec.id} className="mb-1">
              <div className="flex items-center justify-between px-2 pb-1 pt-2">
                <strong className="text-sm">{sec.title}</strong>
                <span className="font-num text-xs text-text-muted">{sec.done} / {sec.total}</span>
              </div>
              <ul>
                {sec.items.map((l) => (
                  <li key={l.id}>
                    <Link
                      href={`/lessons/${l.id}`}
                      aria-current={l.state === "current" ? "page" : undefined}
                      className={cn("flex items-center gap-2.5 rounded-[14px] px-2.5 py-[9px] transition-[background,transform] hover:-translate-x-[3px] hover:bg-primary-soft", l.state === "current" && "bg-primary-soft")}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "flex size-7 flex-none items-center justify-center rounded-[9px] font-num text-[11px] font-bold",
                          l.state === "done" ? "bg-[#E6F5EC] text-[#17663C]" : l.state === "current" ? "bg-accent text-on-accent" : "bg-surface-2 text-text-muted",
                        )}
                      >
                        {l.state === "done" ? <Check size={14} /> : l.state === "current" ? <Play size={12} fill="currentColor" /> : l.n}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span dir="ltr" className={cn("block truncate text-right text-[13px]", l.state === "current" && "font-semibold")}>{l.title}</span>
                        <span className="block text-[11px] text-text-muted">
                          {lessonMeta(l)}
                          <span className="sr-only">{l.state === "done" ? " · خلّصته" : ""}</span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </aside>

        <section className="order-1 flex min-w-0 flex-[1_1_600px] flex-col gap-4 lg:order-none">
          <Player lesson={lesson} watermark={watermark} />

          <div className="flex flex-wrap items-start gap-4">
            <div className="min-w-[min(100%,260px)] flex-[1_1_260px]">
              {outline.current ? <div className="text-[13px] text-text-muted">{outline.current.section} · الدرس {outline.current.n}</div> : null}
              <h2 dir="ltr" className="mt-1 text-right text-[24px] font-bold sm:text-[26px]">{lesson.title}</h2>
              {lesson.description ? <p className="mt-2 max-w-[640px] whitespace-pre-line text-[15px] leading-[1.8] text-text-muted">{lesson.description}</p> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {lesson.completed ? (
                <span className="flex h-12 items-center gap-2 rounded-full bg-[#E6F5EC] px-5 text-[15px] font-semibold text-[#17663C]">
                  <Check size={17} aria-hidden /> خلّصته
                </span>
              ) : (
                <button
                  type="button"
                  onClick={finish}
                  disabled={progress.isPending}
                  className="h-12 rounded-full bg-accent px-5 text-[15px] font-semibold text-on-accent transition-transform hover:-translate-y-0.5 disabled:opacity-60"
                >
                  خلّصت الدرس
                </button>
              )}
              {lesson.quiz_exam_id ? (
                <Link href={`/exams/${lesson.quiz_exam_id}`} className="flex h-12 items-center rounded-full bg-[#3A1240] px-5 text-[15px] text-white ring-1 ring-white/10 transition-transform hover:-translate-y-0.5">
                  كويز الدرس
                </Link>
              ) : null}
            </div>
          </div>

          {lesson.materials.length ? (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
              {lesson.materials.map((m) => <MaterialCard key={m.id} material={m} />)}
            </div>
          ) : (
            <p className="text-sm text-text-muted">مفيش مرفقات للدرس ده لسه.</p>
          )}

          <nav className="mt-2 flex items-center justify-between border-t border-border pt-4" aria-label="الدرس اللي قبله واللي بعده">
            {lesson.prev_id ? (
              <Button variant="secondary" onClick={() => router.push(`/lessons/${lesson.prev_id}`)}>
                <ArrowRight size={16} className="rtl-flip" /> الدرس اللي قبله
              </Button>
            ) : <span />}
            {lesson.next_id ? (
              <Button onClick={() => router.push(`/lessons/${lesson.next_id}`)}>
                الدرس اللي بعده <ArrowLeft size={16} className="rtl-flip" />
              </Button>
            ) : (
              <Button asChild variant="secondary"><Link href="/lessons">ارجع للدروس</Link></Button>
            )}
          </nav>
        </section>
      </div>
    </div>
  );
}

function Player({ lesson, watermark }: { lesson: LessonDetail; watermark: string }) {
  const rec = lesson.recording;
  return (
    <div className="ds-rise relative aspect-video overflow-hidden rounded-[30px] bg-[#2A0C30] text-[#FCEFF3]">
      <div aria-hidden className="pointer-events-none absolute -left-[120px] -top-[160px] size-[520px] rounded-full bg-accent opacity-[.22] blur-[90px]" />
      <MovingWatermark text={watermark} />
      {rec?.embed_url ? (
        <iframe
          src={rec.embed_url}
          title={lesson.title}
          allowFullScreen
          className="relative h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        />
      ) : rec?.open_url ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
          <a
            href={rec.open_url}
            target="_blank"
            rel="noreferrer"
            aria-label="شغّل التسجيل"
            className="relative flex size-[92px] items-center justify-center rounded-full bg-accent text-on-accent transition-transform hover:scale-110"
          >
            <span aria-hidden className="ds-ping absolute inset-0 rounded-full border-2 border-[#F3B6C6]" />
            <Play size={34} fill="currentColor" aria-hidden />
          </a>
          <span className="text-[13px] text-[#E9C9D3]">التسجيل بيفتح في صفحة جديدة</span>
        </div>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-[#E9C9D3]">التسجيل لسه ما نزلش</div>
      )}
    </div>
  );
}

function MaterialCard({ material: m }: { material: StudentMaterial }) {
  const href = safeHref(m.url);
  const look = m.material_type === "pdf"
    ? { icon: <span className="font-num text-xs font-bold">PDF</span>, cls: "bg-primary-soft text-accent", sub: m.is_downloadable ? "PDF · تحميل" : "PDF · للعرض بس" }
    : m.material_type === "link"
      ? { icon: <Link2 size={18} />, cls: "bg-[#F6EEFB] text-[#6B2A8F]", sub: "لينك" }
      : { icon: <FileText size={18} />, cls: "bg-[#E6F5EC] text-[#17663C]", sub: m.is_downloadable ? "ملف · تحميل" : "ملف · للعرض بس" };
  const body = (
    <>
      <span aria-hidden className={cn("flex size-11 flex-none items-center justify-center rounded-[14px]", look.cls)}>{look.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{m.title}</span>
        <span className="block text-xs text-text-muted">{look.sub}</span>
      </span>
      {m.is_downloadable && m.material_type !== "link" ? <Download size={15} aria-hidden className="text-text-subtle" /> : null}
    </>
  );
  const cls = "flex items-center gap-3 rounded-[20px] border border-border bg-surface p-3.5 text-text";
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cn(cls, "transition-[transform,box-shadow] hover:-translate-y-[3px] hover:shadow-[0_16px_28px_-20px_rgba(58,18,64,.5)]")}>{body}</a>
  ) : (
    <span className={cn(cls, "opacity-60")}>{body}</span>
  );
}
