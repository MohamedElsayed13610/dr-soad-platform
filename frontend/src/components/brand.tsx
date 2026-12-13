"use client";

import { cn } from "@/lib/utils";
import { useBranding } from "@/hooks/use-branding";
import { BrandMark } from "@/components/brand-mark";

const FALLBACK_NAME = "Dr. Soad Hassan";

/**
 * Logo lockup: the uploaded logo (Appearance settings) when there is one, else the hexagon + S
 * mark, then the name from academy_settings and the "EST · SAT Math" subtitle (SPEC §1).
 * FALLBACK_NAME is only shown before /public/branding answers.
 */
export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { data: branding } = useBranding();
  const name = branding?.display_name || FALLBACK_NAME;

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      {branding?.logo_url ? (
        // Served by /api/v1/public/logo/{id} (a redirect to a short-lived signed URL), so
        // next/image's optimizer can't be used here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={branding.logo_url} width={40} height={40} alt={name} className="size-10 rounded-xl object-contain" />
      ) : (
        <BrandMark size={40} />
      )}
      {!compact && (
        <span className="flex flex-col leading-tight" dir="ltr">
          <strong className="text-body-lg font-semibold text-text">{name}</strong>
          <span className="text-overline text-text-subtle">EST · SAT Math</span>
        </span>
      )}
    </div>
  );
}
