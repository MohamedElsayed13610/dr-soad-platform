"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;

export function DialogContent({
  className,
  children,
  side,
  hideClose,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { side?: "end" | "center" | "bottom"; hideClose?: boolean }) {
  const isDrawer = side === "end";
  const isSheet = side === "bottom";
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-[var(--t)]" />
      <DialogPrimitive.Content
        className={cn(
          "fixed z-50 bg-surface-raised shadow-[var(--shadow-3)] transition-transform duration-[var(--t-slow)] focus:outline-none",
          isDrawer
            ? "inset-y-0 end-0 h-full w-full max-w-md overflow-y-auto p-6"
            : isSheet
              ? "ds-sheet-up inset-x-0 bottom-0 mx-auto max-h-[85vh] w-full max-w-[480px] overflow-y-auto rounded-t-[28px] p-6 pb-[max(1.75rem,env(safe-area-inset-bottom))]"
              : // A bottom sheet on phones (PHASE-R R6), centred from sm up.
                "ds-dialog inset-x-0 bottom-0 max-h-[88vh] w-full overflow-y-auto rounded-t-[28px] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[85vh] sm:w-[92vw] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg sm:pb-6",
          className,
        )}
        {...props}
      >
        {children}
        {hideClose ? null : (
          <DialogPrimitive.Close className="absolute end-2.5 top-2.5 grid size-11 place-items-center rounded-full text-text-muted hover:bg-surface-2 hover:text-text" aria-label="إغلاق">
            <X size={18} aria-hidden />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mb-4 flex flex-col gap-1", className)} {...props} />;
}

export function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-h2", className)} {...props} />;
}

export function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("text-body-sm text-text-muted", className)} {...props} />;
}

export const DialogClose = DialogPrimitive.Close;
