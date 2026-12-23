import { MAX_PER_WEEK } from "@dashboard/shared";
import { cn } from "@/lib/cn";

/** How often a habit is meant for: every day (null), or a number of days a week. */
export function PerWeekSelect({ label, value, disabled, bare, onChange, className }: {
  label: string;
  value: number | null;
  disabled?: boolean;
  /** No line to write on: a quiet word in an edit row. */
  bare?: boolean;
  onChange: (perWeek: number | null) => void;
  className?: string;
}) {
  return (
    <span className={cn("relative block", className)}>
      <select
        aria-label={label}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        className={cn(
          "min-h-12 w-full appearance-none bg-transparent pr-7 font-semibold",
          "focus:outline-hidden focus-visible:shadow-[0_1px_0_var(--color-accent)] disabled:opacity-50",
          bare ? "text-base text-muted" : "border-b border-dim text-xl text-text focus:border-accent",
        )}
      >
        <option value="" className="bg-surface text-text">Every day</option>
        {Array.from({ length: MAX_PER_WEEK }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n} className="bg-surface text-text">
            {n === 1 ? "1 time a week" : `${n} times a week`}
          </option>
        ))}
      </select>
      <svg width="13" height="8" viewBox="0 0 13 8" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="pointer-events-none absolute top-1/2 right-1 -mt-1">
        <path d="M1 1l5.5 5.5L12 1" />
      </svg>
    </span>
  );
}
