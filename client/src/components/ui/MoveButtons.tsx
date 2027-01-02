import { announce } from "@/lib/announce";
import { cn } from "@/lib/cn";

const MOVE = "grid h-11 w-11 shrink-0 place-items-center text-muted hover:text-text disabled:opacity-30 aria-disabled:opacity-30 aria-disabled:hover:text-muted";

/** Says where a row went, which is only seen. */
export const sayMoved = (name: string, by: -1 | 1, past: string) => announce(`${name} moved ${by < 0 ? "above" : "below"} ${past}`);

/** Moves a row one place up or down its list. `first` and `last` are aria-disabled, so the keyboard stays on the button as its row reaches the end. */
export function MoveButtons({ name, first, last, disabled, onMove, className }: {
  name: string;
  first: boolean;
  last: boolean;
  disabled?: boolean;
  onMove: (by: -1 | 1) => void;
  className?: string;
}) {
  return (
    <>
      <button type="button" aria-label={`Move ${name} up`} aria-disabled={first} disabled={disabled} onClick={() => !first && onMove(-1)} className={cn(MOVE, className)}>
        <svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M1 9l7-7 7 7" />
        </svg>
      </button>
      <button type="button" aria-label={`Move ${name} down`} aria-disabled={last} disabled={disabled} onClick={() => !last && onMove(1)} className={cn(MOVE, className)}>
        <svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M1 1l7 7 7-7" />
        </svg>
      </button>
    </>
  );
}
