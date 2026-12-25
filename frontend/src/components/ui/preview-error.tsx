"use client";

/** A delete preview that failed to load: said, with retry, never left on «بنحمّل…» (foundation 1.1). */
export function PreviewError({ onRetry }: { onRetry: () => void }) {
  return (
    <span className="block text-danger-fg">
      مقدرناش نعرف هيتمسح إيه.{" "}
      <button type="button" className="font-semibold underline" onClick={onRetry}>
        جرّبي تاني
      </button>
    </span>
  );
}
