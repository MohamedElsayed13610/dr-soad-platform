"use client";

import { useCourses } from "@/hooks/use-courses";
import { useGroupsBoard } from "@/hooks/use-groups";
import type { TargetOption } from "./step-lessons";

/** "لمين الامتحان؟": each Basics group (its course), then "كل طلبة <course>" for each Basics course. */
export function useBuilderTargets() {
  const board = useGroupsBoard();
  const courses = useCourses();
  const targets: TargetOption[] = [];
  for (const g of board.data?.basics ?? []) {
    if (g.course_id && g.track) targets.push({ value: `g:${g.id}`, label: g.name, courseId: g.course_id, groupId: g.id, track: g.track });
  }
  for (const c of courses.data ?? []) {
    if (c.stage === "basics") targets.push({ value: `c:${c.id}`, label: `كل طلبة ${c.title}`, courseId: c.id, groupId: null, track: c.track });
  }
  return { targets, courses: courses.data, isLoading: board.isLoading || courses.isLoading };
}
