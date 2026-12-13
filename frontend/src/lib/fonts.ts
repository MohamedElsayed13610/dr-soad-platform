import { Readex_Pro, Space_Grotesk } from "next/font/google";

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
