/**
 * The client IP the API proxy passes to the backend (docs/dr-soad/SECURITY.md A7).
 *
 * A browser can send its own X-Forwarded-For; each proxy in front of us *appends* the address it
 * saw. So only the right-most `trustedHops` entries were written by infrastructure we trust, and
 * the left-most of those is the real client. With no X-Forwarded-For (local dev, no edge proxy)
 * there is nothing trustworthy to forward, and the backend falls back to the socket peer.
 */
export function trustedClientIp(forwardedFor: string | null, trustedHops = 1): string | null {
  if (!forwardedFor || trustedHops < 1) return null;
  const hops = forwardedFor
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (hops.length === 0) return null;
  const ip = hops[Math.max(0, hops.length - trustedHops)] ?? "";
  // An IPv4/IPv6 literal only: anything else is not something an edge proxy wrote.
  return /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null;
}

/** Request headers a client could use to claim another IP; the proxy never forwards them as sent. */
export const CLIENT_IP_HEADERS = ["x-forwarded-for", "x-real-ip", "forwarded", "cf-connecting-ip", "true-client-ip"];
