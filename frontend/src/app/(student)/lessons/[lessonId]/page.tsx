"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Download, FileQuestion, FileText, Link2, Play } from "lucide-react";
import { LessonPlayer, GONE_MESSAGE } from "@/components/lesson/lesson-player";
import { PlayerFrame, PlayerMessage, WonBurst } from "@/components/lesson/player-frame";
import { YouTubeFrame } from "@/components/lesson/youtube-frame";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-auth";
import { useMyLessonDetail } from "@/hooks/use-my-courses";
import { ApiError } from "@/lib/api";
import { lessonName, prizeLabel, watermarkText, youtubeId } from "@/lib/lessons";
import { morphHero, morphName } from "@/lib/motion";
import { safeHref } from "@/lib/safe-url";
import type { LessonDetail, LessonWatch, StudentMaterial } from "@/lib/types";

// Not found / no access look the same on purpose: the backend answers the same 404 for both, so a
// student can't probe for lessons she can't see (same discipline as the exam runner).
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

/** The lesson page (design v2 Lessons `start="video"`): the video only, in our own player (D6). */
export default function LessonPage() {
  const params = useParams<{ lessonId: string }>();
  const lessonId = Number(params.lessonId);
  const lesson = useMyLessonDetail(Number.isInteger(lessonId) && lessonId > 0 ? lessonId : null);

  if (lesson.isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-14 w-80" />
        <Skeleton className="aspect-video w-full rounded-[30px]" />
      </div>
    );
  }
  const err = lesson.error;
  // Only a real 404 is "not found"; a network failure is an error with retry (foundation 1.1).
  if (err && !(err instanceof ApiError && err.status === 404)) {
    return <ErrorState message={err instanceof ApiError ? err.message : "مقدرناش نحمّل الدرس، اتأكد من النت وجرّب تاني"} onRetry={() => lesson.refetch()} />;
  }
  if (err || !lesson.data) return <LessonNotFound />;
  return <LessonScreen key={lesson.data.id} lesson={lesson.data} />;
}

function LessonScreen({ lesson }: { lesson: LessonDetail }) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [today] = useState(() => new Date());
  const watermark = watermarkText(me?.student_code, me?.full_name, today);
  const [won, setWon] = useState<"no" | "waiting" | "shown">("no");
  // R3: what the winning heartbeat paid, the new total and the sticker it unlocked (the burst).
  const [prize, setPrize] = useState<{ gain: number | null; total: number | null; sticker: string | null }>({ gain: null, total: null, sticker: null });
  const ended = useRef(false);

  // The notebooks show where she stopped: refresh them when she leaves the lesson.
  useEffect(() => () => void queryClient.invalidateQueries({ queryKey: ["me", "lessons"], exact: true }), [queryClient]);

  function onWatch(watch: LessonWatch) {
    // The burst waits for the end of the video (completion comes at 90 %), unless it already ended.
    if (!watch.completed_now) return;
    const paid = watch.points_awarded ?? 0;
    setPrize({ gain: paid > 0 ? paid : null, total: paid > 0 ? (watch.points_total ?? null) : null, sticker: watch.sticker ?? null });
    setWon((w) => (w === "no" ? (ended.current ? "shown" : "waiting") : w));
  }
  function onEnded() {
    ended.current = true;
    setWon((w) => (w === "waiting" ? "shown" : w));
  }

  const nextHref = lesson.next_id ? `/lessons/${lesson.next_id}` : null;
  const overlay = won === "shown" ? <WonBurst title={lessonName(lesson.number, lesson.title).heading} gain={prize.gain} total={prize.total} sticker={prize.sticker} nextHref={nextHref} /> : null;
  const prizePill = prizeLabel({ tracked: lesson.watch.tracked, completed: lesson.watch.completed, isReview: lesson.is_review, gain: lesson.lesson_points || null, paid: lesson.paid });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-[18px] max-sm:flex-col max-sm:items-start max-sm:gap-2.5">
          <Link href="/lessons" className="flex min-h-12 items-center rounded-[15px] border border-border bg-surface px-[18px] shadow-sm">→ الدروس</Link>
          <h1 dir="ltr" className="text-right text-[28px] font-bold leading-tight sm:text-[42px]">{lessonName(lesson.number, lesson.title).full}</h1>
        </div>
        {prizePill ? <span className="flex min-h-11 items-center rounded-[14px] bg-surface-2 px-4 text-[15px] font-semibold">{prizePill}</span> : null}
      </header>

      {/* The notebook the student opened grows into this box (R5.4). */}
      <div ref={morphHero(morphName("lesson", lesson.id))}>
        <Video lesson={lesson} watermark={watermark} overlay={overlay} onWatch={onWatch} onEnded={onEnded} />
      </div>

      {lesson.materials.length ? (
        <div className="flex flex-wrap items-center gap-2" aria-label="ملفات الدرس" role="group">
          <span className="text-sm font-semibold text-text-muted">ملفات الدرس</span>
          {lesson.materials.map((m) => <MaterialChip key={m.id} material={m} />)}
        </div>
      ) : null}

      <nav className="flex items-center justify-between border-t border-border pt-4" aria-label="الدرس اللي قبله واللي بعده">
        {lesson.prev_id ? (
          <Button asChild variant="secondary"><Link href={`/lessons/${lesson.prev_id}`}><ArrowRight size={16} className="rtl-flip" /> الدرس اللي قبله</Link></Button>
        ) : <span />}
        {nextHref ? (
          <Button asChild><Link href={nextHref}>الدرس اللي بعده <ArrowLeft size={16} className="rtl-flip" /></Link></Button>
        ) : <span />}
      </nav>
    </div>
  );
}

function Video({ lesson, watermark, overlay, onWatch, onEnded }: { lesson: LessonDetail; watermark: string; overlay: ReactNode; onWatch: (w: LessonWatch) => void; onEnded: () => void }) {
  const rec = lesson.recording;
  if (rec?.kind === "stream") return <LessonPlayer lesson={lesson} watermark={watermark} overlay={overlay} onWatch={onWatch} onEnded={onEnded} />;

  const ytId = rec?.kind === "youtube" ? youtubeId(rec.embed_url) : null;
  return (
    <PlayerFrame number={lesson.number} watermark={watermark}>
      {!rec ? (
        <PlayerMessage><p>التسجيل لسه ما نزلش</p></PlayerMessage>
      ) : rec.missing ? (
        <PlayerMessage><p>{GONE_MESSAGE}</p></PlayerMessage>
      ) : ytId && rec.embed_url ? (
        <YouTubeFrame
          lessonId={lesson.id}
          videoId={ytId}
          embedUrl={rec.embed_url}
          title={lesson.title}
          tracked={lesson.watch.tracked}
          resumeAt={lesson.watch.last_position_s}
          onWatch={onWatch}
          onEnded={onEnded}
        />
      ) : rec.embed_url ? (
        <iframe src={rec.embed_url} title={lesson.title} allowFullScreen className="absolute inset-0 z-0 size-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope" />
      ) : rec.open_url ? (
        // A Zoom link not matched to a recording yet: the audited redirect, in a new tab (R2.4).
        <PlayerMessage>
          <a href={rec.open_url} target="_blank" rel="noreferrer" aria-label="شغّل التسجيل" className="ds-tap relative grid size-[92px] place-items-center rounded-full bg-white text-[#210A28] transition-transform hover:scale-110">
            <span aria-hidden className="ds-ping absolute inset-0 rounded-full border-2 border-white/70" />
            <Play size={34} fill="currentColor" aria-hidden />
          </a>
          <span className="text-[13px] font-normal">التسجيل بيفتح في صفحة جديدة</span>
        </PlayerMessage>
      ) : (
        <PlayerMessage><p>التسجيل لسه ما نزلش</p></PlayerMessage>
      )}
      {overlay}
    </PlayerFrame>
  );
}

function MaterialChip({ material: m }: { material: StudentMaterial }) {
  const href = safeHref(m.url);
  const icon = m.material_type === "link" ? <Link2 size={15} aria-hidden /> : m.is_downloadable ? <Download size={15} aria-hidden /> : <FileText size={15} aria-hidden />;
  const cls = "flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm";
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={`${cls} transition-colors hover:bg-surface-2`}>{icon}<span>{m.title}</span></a>
  ) : (
    <span className={`${cls} opacity-60`}>{icon}<span>{m.title}</span></span>
  );
}
