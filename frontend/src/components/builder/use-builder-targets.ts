"use client";

import { useGroupsBoard, useStages } from "@/hooks/use-groups";
import type { TargetOption } from "./step-lessons";

/** "لمين الامتحان؟": each Basics group, then «كل طلبة EST · بيزكس» for each Basics stage. */
export function useBuilderTargets() {
  const board = useGroupsBoard();
  const stages = useStages();
  const targets: TargetOption[] = [];
  for (const g of board.data?.basics ?? []) {
    if (g.course_id && g.track) targets.push({ value: `g:${g.id}`, label: g.name, courseId: g.course_id, groupId: g.id, track: g.track });
  }
  for (const s of stages.data ?? []) {
    if (s.stage === "basics" && s.course_id) targets.push({ value: `c:${s.course_id}`, label: `كل طلبة ${s.label}`, courseId: s.course_id, groupId: null, track: s.track });
  }
  // A failed load is said, with retry, never shown as "no groups" (foundation 1.1).
  const error = board.error ?? stages.error ?? null;
  const refetch = () => {
    if (board.error) void board.refetch();
    if (stages.error) void stages.refetch();
  };
  return { targets, isLoading: board.isLoading || stages.isLoading, error, refetch };
}
