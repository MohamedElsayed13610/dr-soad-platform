"use client";

import { useBranding } from "@/hooks/use-branding";

/**
 * A landing-page link to the WhatsApp contact from Settings (SPEC §13). It only opens a chat with a
 * person; nothing is sent automatically. Until a link is set in Settings it falls back to the
 * page's own "#book" anchor, as in the design.
 */
export function WhatsAppLink({ className, style, children }: { className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  const { data } = useBranding();
  const url = data?.whatsapp_url?.trim();
  const external = Boolean(url && /^https:\/\//.test(url));
  return (
    <a
      href={external ? url : "#book"}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className={className}
      style={style}
    >
      {children}
    </a>
  );
}
