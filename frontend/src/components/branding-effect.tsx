"use client";

import { useEffect } from "react";
import { useBranding } from "@/hooks/use-branding";
import { resolveTheme, themeCssVars } from "@/lib/themes";
import { BRAND_VARS_STORAGE_KEY } from "@/lib/theme-script";

// Applies the academy's theme (academy_settings.theme_key + custom colours, SPEC §2) as CSS
// variables once /public/branding answers, and caches them so the next visit paints them before
// React loads (lib/theme-script.ts). Client-side by design: an SSR-time fetch here would couple
// `next build` to the backend being reachable (docs/ARCHITECTURE.md §10).
export function BrandingEffect() {
  const { data } = useBranding();

  useEffect(() => {
    if (!data) return;
    const vars = themeCssVars(resolveTheme(data));
    const root = document.documentElement.style;
    for (const [name, value] of Object.entries(vars)) root.setProperty(name, value);
    try {
      localStorage.setItem(BRAND_VARS_STORAGE_KEY, JSON.stringify(vars));
    } catch {
      // Private window / blocked storage: the theme still applies for this page view.
    }
  }, [data]);

  return null;
}
