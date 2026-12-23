"use client";

import { useEffect, useState } from "react";
import { useIsFetching, type Query } from "@tanstack/react-query";

// Only a screen's first load counts: background refreshes and polls (live page, exam heartbeat)
// keep their data on screen and don't need a bar.
const firstLoad = (query: Query) => query.state.status === "pending";

/** The design's loading bar along the top (`load`), shown while a screen's data is loading for the
 *  first time. It waits 150 ms so cached or quick screens never flash it, then fills and fades. */
export function FetchBar() {
  const loading = useIsFetching({ predicate: firstLoad }) > 0;
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<"idle" | "run" | "done">("idle");

  useEffect(() => {
    if (loading) {
      const start = setTimeout(() => {
        setRun((n) => n + 1);
        setPhase("run");
      }, 150);
      return () => clearTimeout(start);
    }
    const finish = setTimeout(() => setPhase((p) => (p === "run" ? "done" : p)), 0);
    const hide = setTimeout(() => setPhase((p) => (p === "done" ? "idle" : p)), 450);
    return () => {
      clearTimeout(finish);
      clearTimeout(hide);
    };
  }, [loading]);

  if (phase === "idle") return null;
  return <div key={run} aria-hidden className="ds-fetchbar" data-done={phase === "done" ? "" : undefined} />;
}
