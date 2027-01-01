import { forwardRef, type FocusEvent, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** Picks the whole number out, so typing replaces it: with the caret at its end, 150 over a 150 made 150150. */
function selectNumber({ currentTarget: el }: FocusEvent<HTMLInputElement>) {
  const was = el.value;
  if (!was) return;
  el.select();
  // The press that gave the focus puts the caret in after this, so once more when it is over.
  requestAnimationFrame(() => {
    if (document.activeElement === el && el.value === was) el.select();
  });
}

/** One line to write on. */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, onFocus, ...rest }, ref) {
    const number = rest.inputMode === "decimal" || rest.inputMode === "numeric";
    return (
      <input
        ref={ref}
        {...rest}
        onFocus={(e) => {
          if (number) selectNumber(e);
          onFocus?.(e);
        }}
        className={cn(
          "min-h-12 w-full border-b border-dim bg-transparent",
          "text-xl font-medium text-text placeholder:text-dim",
          // The hidden-outline utility, not the none variant, for the forced-colors fallback (see Button).
          "focus:border-accent focus:shadow-[0_1px_0_var(--color-accent)] focus:outline-hidden",
          "aria-[invalid=true]:border-negative",
          className,
        )}
      />
    );
  },
);
