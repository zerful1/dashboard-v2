import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** One line to write on. */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return (
      <input
        ref={ref}
        {...rest}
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
