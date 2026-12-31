import { useLayoutEffect, useRef, type ReactNode } from "react";
import { focusBack, wayBack } from "@/lib/focusBack";

/** Something that failed, said where it would have been, with the way to try again. Its cross is a stop on Home's road. */
export function Problem({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  const retry = useRef<HTMLButtonElement>(null);
  // Once it loads, this gives way to it, and the focus would be lost with the button.
  useLayoutEffect(() => {
    const way = wayBack(retry.current);
    return () => {
      if (way[0] && way[0] === document.activeElement) setTimeout(() => document.activeElement === document.body && focusBack(way));
    };
  }, []);
  return (
    <div className="relative pl-9">
      <svg data-node="problem" aria-hidden="true" width="17" height="17" viewBox="0 0 17 17" className="absolute top-0.5 left-0 text-negative">
        <path d="M1 1l15 15M16 1L1 16" fill="none" stroke="currentColor" strokeWidth="2.5" />
      </svg>
      <p className="place text-lg text-balance">{children}</p>
      {onRetry && (
        <button ref={retry} type="button" onClick={onRetry} className="mt-1 min-h-11 min-w-11 text-left font-semibold underline decoration-1 underline-offset-[6px]">
          Retry
        </button>
      )}
    </div>
  );
}
