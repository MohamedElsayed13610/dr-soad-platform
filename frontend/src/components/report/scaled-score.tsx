import type { scaledBlock } from "@/lib/report";

/** A mock's scaled score, kept on top of its report (SPEC §6.2): where the paper's big number sits
 *  between the scale's ends, and how it was worked out. */
export function ScaledScore({ block }: { block: NonNullable<ReturnType<typeof scaledBlock>> }) {
  const width = Math.round(Math.max(0, Math.min(1, block.bar)) * 100);
  return (
    <section className="flex flex-col gap-2 rounded-[24px] bg-deep px-6 py-5 text-on-dark">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-on-dark-accent">السكور التقديري</h2>
        <span className="rounded-[14px] bg-on-dark-tint px-3.5 py-1.5 text-[13px] text-on-dark-accent">{block.formula}</span>
      </div>
      {/* A number line, low to high from the left, like the scale's ends under it. */}
      <div dir="ltr" className="flex flex-col gap-2">
        <div aria-hidden className="h-3.5 w-full rounded-full bg-on-dark-tint">
          <div className="ds-grow h-3.5 rounded-full bg-accent" style={{ width: `${width}%` }} />
        </div>
        <div aria-hidden className="flex justify-between text-xs text-on-dark-muted">
          <span>{block.min}</span>
          <span>{block.max}</span>
        </div>
      </div>
    </section>
  );
}
