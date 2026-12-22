/**
 * TanStack Query defaults (docs/dr-soad/SECURITY.md, P-SEC "fewer requests").
 *
 * - Data is fresh for a minute; tab focus doesn't refetch every heavy page. Screens that change
 *   while you watch (the admin live roster) polls on purpose instead; the student live page runs on its
 *   own clock and refetches once when its session ends.
 * - A 4xx is an answer (no access, bad input, rate limited), so it is never retried; only network
 *   errors and 5xx get one retry. 401s are already refreshed once inside lib/api.ts.
 * - Polling stops while the tab is hidden.
 */
export const QUERY_STALE_MS = 60_000;
/** SPEC §10: the admin live roster updates every 15 s while its session runs. */
export const ROSTER_POLL_MS = 15_000;

type HttpishError = { status?: number } | null | undefined;

export function shouldRetry(failureCount: number, error: unknown): boolean {
  const status = (error as HttpishError)?.status;
  if (typeof status === "number" && status >= 400 && status < 500) return false;
  return failureCount < 1;
}

/** Poll a live roster only while its session is actually running. */
export function livePollInterval(startsAt: string | undefined, endsAt: string | undefined, now: number = Date.now()): number | false {
  if (!startsAt || !endsAt) return false;
  const start = Date.parse(startsAt) - 15 * 60_000; // join opens up to 15 min early
  const end = Date.parse(endsAt);
  return now >= start && now <= end ? ROSTER_POLL_MS : false;
}
