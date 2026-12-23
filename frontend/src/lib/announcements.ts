// Admin announcements (PHASE-R R6): who an announcement reaches, in the list's words.
import { stageLabel } from "@/lib/courses";
import type { AdminAnnouncementOut } from "@/lib/types";

/** «كل الطلبة», «EST · بيزكس» for a stage, or the group's name. */
export function announcementTarget(a: Pick<AdminAnnouncementOut, "target_type" | "track" | "stage" | "course_title" | "group_name">): string {
  if (a.target_type === "group") return a.group_name ?? "جروب";
  if (a.target_type === "course") return a.track && a.stage ? stageLabel(a.track, a.stage) : (a.course_title ?? "مرحلة");
  return "كل الطلبة";
}
