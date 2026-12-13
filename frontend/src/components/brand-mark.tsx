import { cn } from "@/lib/utils";

/**
 * Dr. Soad logo mark: hexagon + "S" (the SVG used across docs/dr-soad/design). Colours follow the
 * theme through CSS variables. `variant="outline"` is the landing-page header version (outlined
 * hexagon, accent S); `"solid"` is the filled accent hexagon with a white S (admin rail, favicon).
 */
export function BrandMark({
  size = 40,
  variant = "solid",
  className,
}: {
  size?: number;
  variant?: "solid" | "outline";
  className?: string;
}) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 40 40" className={cn("shrink-0", className)}>
      {variant === "solid" ? (
        <path d="M20 2 36 11v18L20 38 4 29V11Z" fill="var(--theme-accent)" />
      ) : (
        <path d="M20 2 36 11v18L20 38 4 29V11Z" fill="none" stroke="var(--brand-200)" strokeWidth="1.6" />
      )}
      <path
        d="M27 13.5c-1.6-1.6-4-2.3-6.6-2.3-3.6 0-6 1.8-6 4.4 0 6 12.6 3.4 12.6 9.4 0 2.7-2.6 4.6-6.4 4.6-2.8 0-5.4-1-7-2.8"
        fill="none"
        stroke={variant === "solid" ? "var(--theme-on-accent)" : "var(--theme-accent)"}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
