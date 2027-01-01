import { cn } from "@/lib/cn";
import { FOCUS } from "@/lib/focus";

/** The arrow to the week, month or day before or after. With no more of them it is aria-disabled, so the keyboard stays on it. */
export function Step({ label, back, end, onClick, className }: { label: string; back?: boolean; end?: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={end || undefined}
      onClick={() => !end && onClick()}
      className={cn("grid h-11 w-11 place-items-center text-muted hover:bg-raised hover:text-text aria-disabled:bg-transparent aria-disabled:opacity-30", FOCUS, className)}
    >
      <svg width="10" height="18" viewBox="0 0 10 18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d={back ? "M9 1L1 9l8 8" : "M1 1l8 8-8 8"} />
      </svg>
    </button>
  );
}
