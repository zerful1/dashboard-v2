import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "selected" | "ghost" | "subtle" | "quiet" | "danger";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

/** A plain word with a line under it, big enough to tap. */
const WORD = "inline-flex min-h-11 min-w-11 items-center gap-2.5 underline decoration-1 underline-offset-[6px]";

const VARIANTS: Record<Variant, string> = {
  // White is the only accent: a filled white block is the one action to take, at most one per screen.
  // Disabled it is an outline: a faded white would still read as the action.
  primary:
    "block-action border border-accent bg-accent text-bg hover:brightness-90 active:brightness-75 disabled:border-edge disabled:bg-transparent disabled:text-muted",
  // The chosen one of a set is wide and white: a state, not an action.
  selected: "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 px-2.5 text-text font-extrabold font-stretch-expanded",
  // Any other action. In a list of them the lines are left out (no-underline) until one is pointed at.
  ghost: `${WORD} font-semibold text-text decoration-text hover:underline hover:decoration-2 disabled:text-muted disabled:decoration-dim`,
  // Dismiss and unchosen set items; no fill even when disabled, as a grey block would pass for selected.
  subtle: "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 px-2.5 font-medium text-muted hover:text-text disabled:bg-transparent disabled:opacity-50",
  // An action that waits at the edge of what it belongs to: Change, Load more.
  quiet: "inline-flex min-h-11 min-w-11 items-center gap-2 font-medium text-muted underline decoration-dim underline-offset-[6px] hover:text-text disabled:opacity-50",
  danger: "inline-flex min-h-14 items-center justify-center gap-2 border border-negative px-5 font-bold text-negative disabled:border-edge disabled:text-muted",
};

/** Button's look for a Link that should read as one; one source, so changes reach both. */
export function buttonClass(variant: Variant = "primary", className?: string): string {
  return cn(
    "transition-[color,filter] disabled:pointer-events-none",
    // outline-hidden, not outline-none: it keeps a forced-colors outline, where the box-shadow ring isn't painted.
    "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
    VARIANTS[variant],
    className,
  );
}

export function Button({ variant = "primary", type = "button", loading, disabled, className, children, ...rest }: Props) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, className)}
    >
      {loading && (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}
