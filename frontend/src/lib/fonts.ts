import { Lalezar, Playpen_Sans_Arabic, Readex_Pro, Space_Grotesk } from "next/font/google";

// Self-hosted via next/font, display: swap — no external font requests at runtime.
// Readex Pro: all UI text, Arabic + Latin. Space Grotesk: numbers, scores, codes (SPEC §1).
export const readex = Readex_Pro({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-readex",
  display: "swap",
});

export const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

// Design v2 (PHASE-R R5): Lalezar for page titles and names on objects, Playpen Sans Arabic for the
// handwritten bits (sticker names, the teacher's note). Lalezar has one weight; Playpen only 600.
export const lalezar = Lalezar({
  subsets: ["arabic", "latin"],
  weight: "400",
  variable: "--font-lalezar",
  display: "swap",
});

export const playpen = Playpen_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: "600",
  variable: "--font-playpen",
  display: "swap",
  preload: false,
  // Next has no fallback metrics for this family (build warning); the plain fallback is fine for a few words.
  adjustFontFallback: false,
});
