"use client";

import { useCallback, useEffect, useRef } from "react";
import { sendLastPing, useWatchPing } from "@/hooks/use-my-courses";
import type { LessonWatch } from "@/lib/types";

/** Brief R2.15: a heartbeat every 10 s while the video plays. */
export const HEARTBEAT_MS = 10_000;

export interface PlayerProbe {
  position: number;
  /** What the player says the video lasts (used for YouTube; the server ignores it for Zoom). */
  duration: number | null;
  playing: boolean;
}

/**
 * Sends the lesson player's heartbeat (services/lesson_watch.py decides what counts): every 10 s
 * while playing, at once on play / pause / end (`ping()`), and a last keepalive one when she
 * leaves the page. One request at a time; a ping asked for meanwhile goes right after it.
 */
export function useWatchHeartbeat(
  lessonId: number,
  tracked: boolean,
  probe: () => PlayerProbe | null,
  onWatch: (watch: LessonWatch) => void,
) {
  const { mutateAsync } = useWatchPing(lessonId);
  const probeRef = useRef(probe);
  const onWatchRef = useRef(onWatch);
  const inFlight = useRef(false);
  const queued = useRef(false);
  const lastSent = useRef<number | null>(null);
  const again = useRef<() => void>(() => undefined);

  useEffect(() => {
    probeRef.current = probe;
    onWatchRef.current = onWatch;
  });

  const ping = useCallback(() => {
    if (!tracked) return;
    if (inFlight.current) {
      queued.current = true;
      return;
    }
    const p = probeRef.current();
    if (!p || !Number.isFinite(p.position)) return;
    inFlight.current = true;
    lastSent.current = p.position;
    const duration = p.duration && Number.isFinite(p.duration) && p.duration > 0 ? Math.round(p.duration * 10) / 10 : null;
    mutateAsync({ position_s: Math.round(p.position * 10) / 10, duration_s: duration })
      .then((watch) => onWatchRef.current(watch))
      .catch(() => undefined) // a missed heartbeat only delays credit; the next one catches up
      .finally(() => {
        inFlight.current = false;
        if (queued.current) {
          queued.current = false;
          again.current();
        }
      });
  }, [tracked, mutateAsync]);

  useEffect(() => {
    again.current = ping;
  }, [ping]);

  useEffect(() => {
    if (!tracked) return;
    const id = window.setInterval(() => {
      if (probeRef.current()?.playing) ping();
    }, HEARTBEAT_MS);

    const leave = () => {
      const p = probeRef.current();
      if (!p || !Number.isFinite(p.position) || p.position === lastSent.current) return;
      lastSent.current = p.position;
      sendLastPing(lessonId, { position_s: Math.round(p.position * 10) / 10, duration_s: p.duration || null });
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") leave();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onHidden);
      leave();
    };
  }, [tracked, lessonId, ping]);

  return ping;
}
