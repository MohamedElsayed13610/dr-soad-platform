// Theme presets for Appearance settings (docs/dr-soad/SPEC.md §2, design Admin-Appearance).
// Mirrors backend/app/core/themes.py — keep the keys and bg/accent/page values in step.
// Pure functions only (no React, no DOM) so they can be unit-tested with node:test.

export type ThemeKey =
  | "plum_rose"
  | "plum_lime"
  | "plum_sky"
  | "graphite_magenta"
  | "mauve_olive"
  | "lilac_milk"
  | "peach_plum"
  | "custom";

export type ThemePreset = {
  key: ThemeKey;
  /** Name as written in the design file. */
  name: string;
  bg: string;
  accent: string;
  onAccent: string;
  onBg: string;
  page: string;
  soft: string;
};

export const DEFAULT_THEME_KEY: ThemeKey = "plum_rose";

export const THEME_PRESETS: readonly ThemePreset[] = [
  { key: "plum_rose", name: "برقوقي وروز · الافتراضي", bg: "#3A1240", accent: "#E0577A", onAccent: "#FFFFFF", onBg: "#FCEFF3", page: "#FFF8F5", soft: "#FCEFF3" },
  { key: "plum_lime", name: "برقوقي وليموني", bg: "#3A1240", accent: "#D7F171", onAccent: "#2A0C30", onBg: "#F7F2FA", page: "#FBFAF4", soft: "#F2F7DC" },
  { key: "plum_sky", name: "برقوقي وسماوي", bg: "#3A1240", accent: "#9AD8F5", onAccent: "#2A0C30", onBg: "#EEF8FD", page: "#F7FBFD", soft: "#E3F3FB" },
  { key: "graphite_magenta", name: "جرافيت وماجنتا", bg: "#1F1A24", accent: "#FF4F9A", onAccent: "#FFFFFF", onBg: "#F5EEF5", page: "#F7F5F8", soft: "#FBE4EF" },
  { key: "mauve_olive", name: "موف وزيتوني", bg: "#5B3A5E", accent: "#A8C3A0", onAccent: "#2A1B2B", onBg: "#F6F2EA", page: "#FAF8F3", soft: "#EAF1E7" },
  { key: "lilac_milk", name: "ليلكي حليبي · فاتح", bg: "#2D1846", accent: "#9B7BE0", onAccent: "#FFFFFF", onBg: "#F3EEFB", page: "#F3EEFB", soft: "#E7DEF8" },
  { key: "peach_plum", name: "خوخي وبرقوقي · فاتح", bg: "#3A1240", accent: "#FF8F6B", onAccent: "#2A0C30", onBg: "#FFF0E8", page: "#FFF0E8", soft: "#FFE1D4" },
];

const DEFAULT_PRESET: ThemePreset = THEME_PRESETS[0] as ThemePreset;

export const CUSTOM_THEME_NAME = "لون مخصص";
export const CUSTOM_PAGE = "#FBF8F8";
const CUSTOM_SOFT = "#F2ECEE";

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: string | null | undefined): value is string {
  return typeof value === "string" && HEX.test(value);
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a #RRGGBB colour. */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** White or deep plum, whichever reads better on `background` (custom colours have no hand-picked pair). */
export function readableOn(background: string): string {
  return contrastRatio(background, "#FFFFFF") >= contrastRatio(background, "#2A0C30") ? "#FFFFFF" : "#2A0C30";
}

/** Mix `hex` toward black by `amount` (0–1). Used for the hover/deep shade of the main colour. */
export function darken(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(c * (1 - amount)).toString(16).padStart(2, "0");
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`.toUpperCase();
}

export type ThemeInput = { theme_key?: string | null; custom_primary?: string | null; custom_accent?: string | null };

/** The preset to show for saved settings. Unknown keys and an incomplete custom theme fall back to the default. */
export function resolveTheme(input: ThemeInput | null | undefined): ThemePreset {
  const key = input?.theme_key ?? DEFAULT_THEME_KEY;
  if (key === "custom" && isHexColor(input?.custom_primary) && isHexColor(input?.custom_accent)) {
    const bg = input.custom_primary.toUpperCase();
    const accent = input.custom_accent.toUpperCase();
    return { key: "custom", name: CUSTOM_THEME_NAME, bg, accent, onAccent: readableOn(accent), onBg: readableOn(bg), page: CUSTOM_PAGE, soft: CUSTOM_SOFT };
  }
  return THEME_PRESETS.find((p) => p.key === key) ?? DEFAULT_PRESET;
}

/** CSS custom properties for a theme (consumed by styles/globals.css). Light page colour only:
 *  dark mode keeps its own surfaces and only takes bg/accent from the theme. */
export function themeCssVars(theme: ThemePreset): Record<string, string> {
  return {
    "--theme-bg": theme.bg,
    "--theme-bg-deep": darken(theme.bg, 0.28),
    "--theme-on-bg": theme.onBg,
    "--theme-accent": theme.accent,
    "--theme-on-accent": theme.onAccent,
    "--theme-page": theme.page,
    "--theme-soft": theme.soft,
    "--n-50": theme.page,
  };
}
