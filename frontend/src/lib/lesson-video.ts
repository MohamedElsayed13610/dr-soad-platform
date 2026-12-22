import type { AdminVideo, ZoomPick } from "@/lib/types";

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "youtu.be", "m.youtube.com"]);

function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** A Zoom recording link (share or play), as services/zoom.py `is_zoom_link` reads it. */
export function isZoomLink(url: string): boolean {
  const host = hostOf(url);
  if (!host || !(host === "zoom.us" || host.endsWith(".zoom.us"))) return false;
  return /\/rec\/(share|play)\//.test(url);
}

/**
 * Whether a pasted link's watch can count (services/video.py TRACKED_SOURCES): YouTube can; Drive,
 * other hosts and a Zoom link not matched to a recording can't («مش هيتحسبله مشاهدة ولا نقط»).
 */
export function linkCounts(url: string): "none" | "counts" | "no" {
  if (!url.trim()) return "none";
  const host = hostOf(url);
  return host && YOUTUBE_HOSTS.has(host) ? "counts" : "no";
}

/** What the lesson form's video field holds. */
export type VideoChoice =
  | { mode: "keep" } // a linked Zoom recording, unchanged
  | { mode: "zoom"; pick: ZoomPick }
  | { mode: "url"; url: string };

/**
 * The lesson payload's video part. "keep" sends nothing: sending recording_url without zoom would
 * unlink the recording (schemas/courses.py LessonPatch).
 */
export function videoPayload(choice: VideoChoice): { zoom?: ZoomPick; recording_url?: string | null } {
  if (choice.mode === "keep") return {};
  if (choice.mode === "zoom") return { zoom: choice.pick };
  return { recording_url: choice.url.trim() || null };
}

export interface VideoBadge {
  label: string;
  tone: "neutral" | "success" | "warning" | "danger" | "info";
}

/** The badge on a lesson row of /admin/lessons. */
export function videoBadge(video: AdminVideo | null): VideoBadge {
  if (!video?.source) return { label: "من غير فيديو", tone: "neutral" };
  if (video.missing) return { label: "التسجيل اتمسح من Zoom", tone: "danger" };
  if (video.source === "zoom") return { label: "تسجيل Zoom", tone: "success" };
  if (video.source === "zoom_link") return { label: "لسه لينك Zoom", tone: "warning" };
  if (video.source === "youtube") return { label: "يوتيوب", tone: "info" };
  return { label: "فيه فيديو", tone: "neutral" };
}

/** «12 MB», «1.4 GB». */
export function fileSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}
