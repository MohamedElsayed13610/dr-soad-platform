/**
 * A stored link is only followed when it is http(s) (SECURITY.md B5). The backend refuses other
 * schemes on save; this also covers rows saved before that check (e.g. a `javascript:` link).
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}
