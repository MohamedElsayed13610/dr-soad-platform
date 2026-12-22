"use client";

import { useEffect, useRef, useState } from "react";
import { useWatchHeartbeat, type PlayerProbe } from "@/hooks/use-watch-heartbeat";
import type { LessonWatch } from "@/lib/types";

// The few parts of the YouTube IFrame Player API that this page uses.
interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}
interface YTStateEvent {
  data: number;
}
interface YTNamespace {
  Player: new (el: HTMLElement, options: Record<string, unknown>) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;

let apiPromise: Promise<YTNamespace> | null = null;

/** Loads https://www.youtube.com/iframe_api once (the CSP's script-src allows that host for this). */
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (window.YT) resolve(window.YT);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error("youtube api"));
      };
      document.head.appendChild(script);
    });
  }
  return apiPromise;
}

/**
 * A YouTube lesson: YouTube's own player (privacy-enhanced host) inside the lesson box, its watch
 * tracked through the IFrame Player API (brief R2.16). Seeking can't be limited inside YouTube's
 * player; the server ignores jumps anyway. If the API can't load, the plain embed still plays,
 * untracked.
 */
export function YouTubeFrame({ lessonId, videoId, embedUrl, title, tracked, resumeAt, onWatch, onEnded }: {
  lessonId: number;
  videoId: string;
  embedUrl: string;
  title: string;
  tracked: boolean;
  resumeAt: number;
  onWatch: (watch: LessonWatch) => void;
  onEnded: () => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [apiFailed, setApiFailed] = useState(false);
  const player = useRef<YTPlayer | null>(null);
  const snapshot = useRef<PlayerProbe>({ position: resumeAt, duration: null, playing: false });
  const onEndedRef = useRef(onEnded);

  useEffect(() => {
    onEndedRef.current = onEnded;
  });

  const ping = useWatchHeartbeat(lessonId, tracked, () => {
    const p = player.current;
    if (p) {
      try {
        snapshot.current = { position: p.getCurrentTime(), duration: p.getDuration() || null, playing: p.getPlayerState() === PLAYING };
      } catch {
        // the player is being torn down: keep the last snapshot
      }
    }
    return snapshot.current;
  }, onWatch);
  const pingRef = useRef(ping);
  useEffect(() => {
    pingRef.current = ping;
  });

  useEffect(() => {
    let cancelled = false;
    const box = holder.current;
    if (!box) return;
    // YouTube replaces the element it is given with its iframe: give it one React doesn't own.
    const target = document.createElement("div");
    box.appendChild(target);
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        player.current = new YT.Player(target, {
          videoId,
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: { rel: 0, playsinline: 1, start: Math.floor(resumeAt > 3 ? resumeAt : 0), origin: window.location.origin },
          events: {
            onStateChange: (e: YTStateEvent) => {
              if (e.data === PLAYING || e.data === PAUSED || e.data === ENDED) pingRef.current();
              if (e.data === ENDED) onEndedRef.current();
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) setApiFailed(true);
      });
    return () => {
      cancelled = true;
      try {
        player.current?.destroy();
      } catch {
        // already gone
      }
      player.current = null;
      box.replaceChildren();
    };
    // The video and its start point are fixed for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  return (
    <div className="absolute inset-0 z-0 [&_iframe]:size-full">
      <div ref={holder} className="size-full" />
      {apiFailed ? (
        // The API didn't load (blocked or offline): the plain embed still plays, untracked.
        <iframe src={embedUrl} title={title} allowFullScreen className="absolute inset-0 size-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope" />
      ) : null}
    </div>
  );
}
