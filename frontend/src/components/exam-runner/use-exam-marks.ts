"use client";

import { useEffect, useState } from "react";

interface Marks {
  flags: number[]; // question ids marked "راجعه بعدين"
  struck: Record<number, number[]>; // question id -> struck choice ids
}

const EMPTY: Marks = { flags: [], struck: {} };
const storageKey = (attemptId: number) => `exam-marks-${attemptId}`;

/** Drop an attempt's marks once it can't be answered any more. */
export function clearExamMarks(attemptId: number) {
  try {
    localStorage.removeItem(storageKey(attemptId));
  } catch {
    // blocked storage: nothing was kept
  }
}

function read(key: string): Marks {
  if (typeof window === "undefined") return EMPTY;
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (value && Array.isArray(value.flags) && value.struck && typeof value.struck === "object") return value as Marks;
  } catch {
    // corrupt or blocked storage: start clean
  }
  return EMPTY;
}

/** SPEC §6.3 "client only": review flags and struck-out choices stay on this device (they survive
 *  a refresh or a new tab, never reach the server). */
export function useExamMarks(attemptId: number) {
  const key = storageKey(attemptId);
  const [marks, setMarks] = useState<Marks>(() => read(key));

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(marks));
    } catch {
      // storage full or blocked: marks just won't survive a refresh
    }
  }, [key, marks]);

  return {
    isFlagged: (questionId: number) => marks.flags.includes(questionId),
    flaggedCount: marks.flags.length,
    toggleFlag: (questionId: number) =>
      setMarks((m) => ({ ...m, flags: m.flags.includes(questionId) ? m.flags.filter((id) => id !== questionId) : [...m.flags, questionId] })),
    isStruck: (questionId: number, choiceId: number) => (marks.struck[questionId] ?? []).includes(choiceId),
    toggleStrike: (questionId: number, choiceId: number) =>
      setMarks((m) => {
        const list = m.struck[questionId] ?? [];
        const next = list.includes(choiceId) ? list.filter((id) => id !== choiceId) : [...list, choiceId];
        return { ...m, struck: { ...m.struck, [questionId]: next } };
      }),
    unstrike: (questionId: number, choiceId: number) =>
      setMarks((m) => ({ ...m, struck: { ...m.struck, [questionId]: (m.struck[questionId] ?? []).filter((id) => id !== choiceId) } })),
  };
}
