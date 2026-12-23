"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Maximize, Minimize, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { PlayerFrame, PlayerMessage } from "@/components/lesson/player-frame";
import { usePlayback } from "@/hooks/use-my-courses";
import { useWatchHeartbeat, type PlayerProbe } from "@/hooks/use-watch-heartbeat";
import { ApiError } from "@/lib/api";
import { advanceReached, clock, nextSpeed, seekLimit, speedLabel } from "@/lib/lessons";
import type { LessonDetail, LessonWatch } from "@/lib/types";
import { cn } from "@/lib/utils";

export const GONE_MESSAGE = "التسجيل ده مش متاح دلوقتي. كلّم د. سعاد.";
const STEP_S = 5;
const HIDE_CONTROLS_MS = 2600;

type Fail = { message: string; gone: boolean } | null;

/**
 * Our own player for a Zoom recording (brief R2.11–12): a `<video>` fed only by the backend stream
 * (api/v1/zoom_stream.py), our own controls, keyboard (space, arrows, F, M), resume point, the
 * moving watermark on top in full screen too, and the watch heartbeat. `controlsList="nodownload"`,
 * no context menu and no picture-in-picture deter casual copying; it is not DRM (SECURITY.md).
 */
export function LessonPlayer({ lesson, watermark, overlay, onWatch, onEnded }: {
  lesson: LessonDetail;
  watermark: string;
  overlay?: ReactNode;
  onWatch: (watch: LessonWatch) => void;
  onEnded: () => void;
}) {
  const missing = Boolean(lesson.recording?.missing);
  const playback = usePlayback(lesson.id, !missing);
  const frameRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const completed = lesson.watch.completed;
  const [resumeAt] = useState(() => lesson.watch.last_position_s);
  const reached = useRef(lesson.watch.max_position_s);
  const previous = useRef(resumeAt);
  const restoreAt = useRef<number | null>(resumeAt > 3 ? resumeAt : null);
  const snapshot = useRef<PlayerProbe>({ position: resumeAt, duration: null, playing: false });
  const retried = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [current, setCurrent] = useState(resumeAt);
  const [duration, setDuration] = useState<number>(0);
  const [rate, setRate] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsShown, setControlsShown] = useState(true);
  const [fail, setFail] = useState<Fail>(null);
  const hideTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    reached.current = Math.max(reached.current, lesson.watch.max_position_s);
  }, [lesson.watch.max_position_s]);

  const ping = useWatchHeartbeat(lesson.id, lesson.watch.tracked, () => snapshot.current, onWatch);

  const playbackError = playback.error;
  const playbackFail: Fail = missing
    ? { message: GONE_MESSAGE, gone: true }
    : playbackError
      ? playbackError instanceof ApiError && playbackError.status === 410
        ? { message: GONE_MESSAGE, gone: true }
        : { message: playbackError instanceof ApiError ? playbackError.message : "الفيديو مش راضي يشتغل دلوقتي.", gone: false }
      : null;
  const shownFail = playbackFail ?? fail;

  // ----------------------------------------------------------------- controls ----
  const video = () => videoRef.current;

  const toggle = useCallback(() => {
    const v = video();
    if (!v) return;
    if (v.paused || v.ended) void v.play().catch(() => undefined);
    else v.pause();
  }, []);

  const seekTo = useCallback((target: number) => {
    const v = video();
    if (!v) return;
    const end = Number.isFinite(v.duration) ? v.duration : target;
    const allowed = seekLimit(Math.min(Math.max(target, 0), end), reached.current, completed);
    v.currentTime = allowed;
    setCurrent(allowed);
  }, [completed]);

  const changeSpeed = () => {
    const next = nextSpeed(rate);
    setRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const toggleMute = () => {
    const v = video();
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  const toggleFullscreen = useCallback(() => {
    const frame = frameRef.current;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (frame?.requestFullscreen) {
      // The whole frame goes full screen, so the watermark and our controls stay on top.
      void frame.requestFullscreen().catch(() => undefined);
    } else {
      v?.webkitEnterFullscreen?.(); // iPhone: only the video element can (its own controls)
    }
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const showControls = useCallback(() => {
    setControlsShown(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) setControlsShown(false);
    }, HIDE_CONTROLS_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const target = e.target as HTMLElement;
    const onControl = target.tagName === "INPUT" || target.tagName === "BUTTON" || target.tagName === "A";
    const key = e.key.toLowerCase();
    if (key === "f") toggleFullscreen();
    else if (key === "m") toggleMute();
    else if (onControl) return; // the seek bar and the buttons handle their own keys
    else if (key === " " || key === "k") toggle();
    else if (key === "arrowright") seekTo((videoRef.current?.currentTime ?? 0) + STEP_S);
    else if (key === "arrowleft") seekTo((videoRef.current?.currentTime ?? 0) - STEP_S);
    else if (key === "arrowup" || key === "arrowdown") {
      const v = video();
      if (v) v.volume = Math.min(1, Math.max(0, v.volume + (key === "arrowup" ? 0.1 : -0.1)));
    } else return;
    e.preventDefault();
    showControls();
  }

  // ----------------------------------------------------------- video events ----
  function remember(v: HTMLVideoElement) {
    snapshot.current = { position: v.currentTime, duration: Number.isFinite(v.duration) ? v.duration : null, playing: !v.paused && !v.ended };
  }

  function onLoadedMetadata() {
    const v = video();
    if (!v) return;
    setDuration(Number.isFinite(v.duration) ? v.duration : playback.data?.duration_s ?? 0);
    v.playbackRate = rate;
    const at = restoreAt.current;
    restoreAt.current = null;
    if (at !== null && at < v.duration - 5) {
      v.currentTime = Math.min(at, completed ? at : reached.current);
      previous.current = v.currentTime;
    }
    remember(v);
  }

  function onTimeUpdate() {
    const v = video();
    if (!v) return;
    reached.current = advanceReached(reached.current, previous.current, v.currentTime);
    previous.current = v.currentTime;
    setCurrent(v.currentTime);
    remember(v);
  }

  function onSeeking() {
    const v = video();
    if (!v) return;
    // A first watch can't jump past what she watched (brief R2.15); the server ignores jumps anyway.
    if (!completed && v.currentTime > reached.current + 1.5) v.currentTime = reached.current;
    previous.current = v.currentTime;
  }

  function onPlay() {
    setPlaying(true);
    setStarted(true);
    setFail(null);
    const v = video();
    if (v) remember(v);
    ping();
    showControls();
  }

  function onPause() {
    setPlaying(false);
    setControlsShown(true);
    const v = video();
    if (v) remember(v);
    ping();
  }

  function onVideoEnded() {
    onPause();
    onEnded();
  }

  function onError() {
    const v = video();
    const at = v?.currentTime ?? snapshot.current.position;
    setPlaying(false);
    setBuffering(false);
    if (!retried.current) {
      // Most often the 6-hour link ran out or Zoom hiccuped: ask for a fresh link once, quietly.
      retried.current = true;
      restoreAt.current = at;
      void playback.refetch();
      return;
    }
    setFail({ message: "الفيديو مش راضي يشتغل دلوقتي.", gone: false });
  }

  function retry() {
    retried.current = false;
    restoreAt.current = snapshot.current.position;
    setFail(null);
    void playback.refetch();
  }

  const src = playback.data?.src;
  const total = duration || playback.data?.duration_s || lesson.duration_minutes * 60;
  const idle = !playing && !buffering && !shownFail && Boolean(src);

  return (
    <PlayerFrame
      ref={frameRef}
      number={lesson.number}
      watermark={watermark}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      onMouseMove={showControls}
      onTouchStart={showControls}
      className={cn("outline-none focus-visible:ring-4 focus-visible:ring-[#D7F171]/60 [&:fullscreen]:rounded-none", !controlsShown && playing && "cursor-none")}
    >
      {src && !shownFail ? (
        <video
          key={playback.dataUpdatedAt}
          ref={videoRef}
          src={src}
          preload="metadata"
          playsInline
          controlsList="nodownload noremoteplayback noplaybackrate"
          disablePictureInPicture
          disableRemotePlayback
          onContextMenu={(e) => e.preventDefault()}
          onClick={toggle}
          onLoadedMetadata={onLoadedMetadata}
          onDurationChange={() => { const v = video(); if (v && Number.isFinite(v.duration)) setDuration(v.duration); }}
          onTimeUpdate={onTimeUpdate}
          onSeeking={onSeeking}
          onPlay={onPlay}
          onPause={onPause}
          onEnded={onVideoEnded}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onError={onError}
          className="absolute inset-0 z-0 size-full bg-black/30 object-contain"
        />
      ) : null}

      {shownFail ? (
        <PlayerMessage>
          <p className="max-w-md">{shownFail.message}</p>
          {!shownFail.gone ? (
            <button type="button" onClick={retry} className="flex min-h-12 items-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-bold text-[#210A28]">
              <RotateCcw size={17} aria-hidden /> جرّب تاني
            </button>
          ) : null}
        </PlayerMessage>
      ) : !src || buffering ? (
        <div className="absolute inset-0 z-10 grid place-items-center" role="status" aria-label="الفيديو بيحمّل">
          <span aria-hidden className="ds-spin size-14 rounded-full border-4 border-white/25 border-t-white" />
        </div>
      ) : null}

      {idle ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3">
          <button
            type="button"
            onClick={toggle}
            aria-label="شغّل الدرس"
            className="ds-tap grid size-[88px] place-items-center rounded-full bg-white text-[#210A28] transition-transform hover:scale-105 sm:size-[116px]"
          >
            <Play aria-hidden fill="currentColor" className="size-9 sm:size-[50px]" />
          </button>
          {!started && resumeAt > 3 ? <span className="rounded-xl bg-black/45 px-3 py-1 text-[15px] font-semibold">كمّل من <span className="font-num">{clock(resumeAt)}</span></span> : null}
        </div>
      ) : null}

      {src && !shownFail ? (
        <div
          dir="ltr"
          className={cn(
            "absolute inset-x-0 bottom-0 z-20 flex items-center gap-4 bg-[rgb(10_4_14/0.6)] px-6 py-[18px] transition-opacity duration-300 max-sm:flex-wrap max-sm:gap-2 max-sm:px-3 max-sm:pb-2.5 max-sm:pt-1.5",
            !controlsShown && playing && "pointer-events-none opacity-0",
          )}
        >
          <button type="button" onClick={toggle} className="min-h-[46px] min-w-[84px] rounded-[14px] bg-white text-[15px] font-bold text-[#210A28]">
            {playing ? "وقّف" : "شغّل"}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(total, 1)}
            step="any"
            value={Math.min(current, Math.max(total, 1))}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="مكانك في الفيديو"
            aria-valuetext={`${clock(current)} من ${clock(total)}`}
            className="h-[30px] min-w-0 flex-1 accent-[#D7F171] max-sm:order-first max-sm:h-[26px] max-sm:basis-full"
          />
          <span className="whitespace-nowrap font-num text-base font-bold max-sm:mr-auto max-sm:text-sm">
            {clock(current)} / {clock(total)}
          </span>
          <button
            type="button"
            onClick={changeSpeed}
            aria-label={`السرعة ${speedLabel(rate)}، دوس عشان تغيّرها`}
            className="grid min-h-[46px] min-w-[46px] place-items-center rounded-[14px] border border-white/35 px-2.5 font-num text-[15px] font-bold"
          >
            {speedLabel(rate)}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label="الصوت"
            aria-pressed={!muted}
            className="grid min-h-[46px] min-w-[46px] place-items-center rounded-[14px] border border-white/35 px-2.5 max-sm:hidden"
          >
            {muted ? <VolumeX size={22} aria-hidden /> : <Volume2 size={22} aria-hidden />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? "صغّر الفيديو" : "كبّر الفيديو على الشاشة كلها"}
            className="grid min-h-[46px] min-w-[46px] place-items-center rounded-[14px] border border-white/35 px-2.5"
          >
            {fullscreen ? <Minimize size={22} aria-hidden /> : <Maximize size={22} aria-hidden />}
          </button>
        </div>
      ) : null}

      {overlay}
    </PlayerFrame>
  );
}
