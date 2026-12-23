import { MAX_PER_WEEK } from "@dashboard/shared";
import { cn } from "@/lib/cn";

/** How often a habit is meant for: every day (null), or a number of days a week. */
export function PerWeekSelect({ label, value, disabled, onChange, className }: {
  label: string;
  value: number | null;
  disabled?: boolean;
  onChange: (perWeek: number | null) => void;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      className={cn("rounded-xl border border-edge bg-surface px-3 py-2 text-sm text-text focus:border-accent focus:outline-hidden", className)}
    >
      <option value="">Every day</option>
      {Array.from({ length: MAX_PER_WEEK }, (_, i) => i + 1).map((n) => (
        <option key={n} value={n}>
          {n === 1 ? "1 time a week" : `${n} times a week`}
        </option>
      ))}
    </select>
  );
}
