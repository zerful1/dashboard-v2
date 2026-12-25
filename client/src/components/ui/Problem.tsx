import type { ReactNode } from "react";

/** Something that failed, said where it would have been, with the way to try again. Its cross is a stop on Home's road. */
export function Problem({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="relative pl-9">
      <svg data-node="problem" aria-hidden="true" width="17" height="17" viewBox="0 0 17 17" className="absolute top-0.5 left-0 text-negative">
        <path d="M1 1l15 15M16 1L1 16" fill="none" stroke="currentColor" strokeWidth="2.5" />
      </svg>
      <p className="place text-lg text-balance">{children}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-1 min-h-11 min-w-11 text-left font-semibold underline decoration-1 underline-offset-[6px]">
          Retry
        </button>
      )}
    </div>
  );
}
