import { cn } from "@/lib/utils";

/*
 * Loading shapes for the object lists (PHASE-R R5.4): each one is the outline of the object that
 * replaces it, the same size, so nothing jumps when the data lands. Hidden from screen readers;
 * the list around them carries aria-busy.
 */

/** A lesson notebook (`LessonNotebook`): cover, spiral and the paper label. */
export function NotebookSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("flex justify-center", className)}>
      <div className="relative h-[352px] w-full max-w-[330px]">
        <span className="ds-skel absolute bottom-2.5 left-2.5 right-4 top-0 rounded-[16px_6px_6px_16px]" />
        <span className="absolute bottom-7 right-[3px] top-[18px] w-7 rounded bg-border/70" />
        <span className="absolute bottom-6 left-6 right-11 h-24 -rotate-[1.2deg] rounded-[10px] bg-surface/70" />
      </div>
    </div>
  );
}

/** A student folder (`StudentFolder`): tab, body and the front flap. */
export function FolderSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative h-[236px] w-full", className)}>
      <span className="ds-skel absolute right-0 top-0 h-11 w-[54%] rounded-t-2xl" />
      <span className="ds-skel absolute inset-x-0 bottom-0 top-[30px] rounded-[18px_0_22px_22px]" />
      <span className="absolute inset-x-0 bottom-0 top-[88px] flex flex-col justify-end gap-2 rounded-[8px_8px_22px_22px] bg-surface/45 px-[18px] pb-4">
        <span className="h-6 w-3/5 rounded-md bg-surface/80" />
        <span className="h-3.5 w-2/5 rounded bg-surface/80" />
      </span>
    </div>
  );
}

/** A group box (`GroupBox`): the member tabs rising out of it, the box and its paper label. */
export function BoxSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pt-9", className)}>
      <div className="relative h-[226px] w-full">
        <span className="absolute inset-x-[22px] -top-[22px] flex h-[70px] items-end gap-1">
          {[50, 40, 56, 44].map((h, i) => <span key={i} className="ds-skel max-w-11 flex-1 rounded-t-lg" style={{ height: h }} />)}
        </span>
        <span className="ds-skel absolute inset-0 rounded-[18px]" />
        <span className="absolute inset-x-5 bottom-5 top-[72px] rounded-xl bg-surface/70" />
      </div>
    </div>
  );
}

/** An exam paper (`ExamPaper`): the clip and the sheet with its coloured top edge. */
export function PaperSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative pt-4", className)}>
      <span className="absolute left-1/2 top-1.5 z-[1] -ml-[41px] h-7 w-[82px] rounded-[8px_8px_5px_5px] bg-border" />
      <div className="ds-skel flex min-h-[268px] flex-col gap-3 rounded-[14px] border-t-[12px] border-border px-[18px] pb-[18px] pt-[30px]">
        <span className="h-7 w-3/4 rounded-md bg-surface/70" />
        <span className="h-4 w-1/2 rounded bg-surface/70" />
        <span className="mt-auto h-11 rounded-full bg-surface/70" />
      </div>
    </div>
  );
}
