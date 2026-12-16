import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The design system's typography classes (styles/globals.css: .text-h1, .text-body-lg, …). Without
// this, tailwind-merge reads `text-body-lg` as a text colour and drops the real colour class next
// to it, e.g. `text-primary-fg` on every size="lg" button (found while previewing P1).
export const TYPE_SCALE = ["display", "h1", "h2", "h3", "body-lg", "body-sm", "label", "caption", "overline", "metric"] as const;

const twMerge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: [...TYPE_SCALE] }] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
