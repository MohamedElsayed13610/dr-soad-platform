"use client";

import { usePathname } from "next/navigation";
import { pageRises } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The page content's short rise/fade when a route opens (PHASE-R R5.4). Used by the areas'
 *  `template.tsx`, which Next remounts on every navigation between their pages. */
export function PageRise({ children, className }: { children: React.ReactNode; className?: string }) {
  const pathname = usePathname();
  return <div className={cn(pageRises(pathname) && "ds-page", className)}>{children}</div>;
}
