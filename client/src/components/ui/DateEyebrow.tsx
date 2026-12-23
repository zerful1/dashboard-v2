import type { ReactNode } from "react";
import { toLocalISO } from "@dashboard/shared";
import { longDate } from "@/lib/dates";
import { FOCUS } from "@/lib/focus";
import { cn } from "@/lib/cn";
import { DateOver } from "./DateOver";

/** A page's date and its control; pass the page's own today, as a second clock runs ahead after midnight. */
export function DateEyebrow({
  date,
  onDate,
  today = toLocalISO(),
  className,
  children,
}: {
  date: string;
  onDate: (d: string) => void;
  today?: string;
  /** The words' own look, when the date is the page's heading. */
  className?: string;
  /** Other words for the date ("Today"); the long date without it. */
  children?: ReactNode;
}) {
  return (
    <span className="flex flex-wrap items-center gap-x-5">
      <DateOver
        date={date}
        onDate={onDate}
        today={today}
        now={date === today ? "today" : longDate(date)}
        className={cn("inline-flex min-h-11 items-center gap-2 font-medium", className)}
      >
        <span>{children ?? longDate(date)}</span>
        <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.6" className="shrink-0">
          <path d="M1 1.5l5 5 5-5" />
        </svg>
      </DateOver>
      {date !== today && (
        <button
          type="button"
          onClick={() => onDate(today)}
          className={cn("min-h-11 text-[15px] font-medium text-muted underline decoration-dim underline-offset-[6px] hover:text-text", FOCUS)}
        >
          Back to today
        </button>
      )}
    </span>
  );
}
