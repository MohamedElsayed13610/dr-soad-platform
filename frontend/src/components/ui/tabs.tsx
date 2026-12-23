"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";
import { pillOnSelected } from "@/lib/motion";
import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      ref={pillOnSelected}
      className={cn("inline-flex items-center gap-1 rounded-md bg-surface-2 p-1", className)}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        // The active background is ::before (ds-pill), so it slides between tabs (R5.4).
        "ds-pill inline-flex min-h-11 items-center justify-center rounded-[calc(var(--radius-md)-4px)] px-3.5 py-2 text-body-sm font-medium text-text-muted transition-colors",
        "[--pill-shadow:var(--shadow-1)] [--pill:var(--surface)] data-[state=active]:text-text",
        className,
      )}
      {...props}
    />
  );
}

export const TabsContent = TabsPrimitive.Content;
