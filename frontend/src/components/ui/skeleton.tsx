import { cn } from "@/lib/utils";

/** A loading placeholder with a soft sweep (globals.css `ds-skel`; still under reduced motion). */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("ds-skel rounded-md", className)} aria-hidden {...props} />;
}
