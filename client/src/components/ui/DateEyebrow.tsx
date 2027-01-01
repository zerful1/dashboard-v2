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
  hang = false,
  children,
}: {
  date: string;
  onDate: (d: string) => void;
  today?: string;
  /** The words' own look, when the date is the page's heading. */
  className?: string;
  /** Back to today hangs in the gap under the date, so going to another day moves nothing below. */
  hang?: boolean;
  /** Other words for the date ("Today"); the long date without it. */
  children?: ReactNode;
}) {
  return (
    <span className={cn("flex flex-wrap items-center gap-x-5", hang && "relative")}>
      <DateOver
        date={date}
        onDate={onDate}
        today={today}
        now={date === today ? "today" : longDate(date, today)}
        className={cn("inline-flex min-h-11 items-center gap-2 font-medium", className)}
      >
        <span>{children ?? longDate(date, today)}</span>
        <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.6" className="shrink-0">
          <path d="M1 1.5l5 5 5-5" />
        </svg>
      </DateOver>
      {date !== today && (
        <button
          type="button"
          onClick={() => onDate(today)}
          className={cn(
            "min-h-11 text-[0.9375rem] font-medium text-muted underline decoration-dim underline-offset-[6px] hover:text-text",
            // On the narrowest phones the page's buttons have wrapped to this line, so there it stands level with them.
            hang && "absolute top-full left-0 whitespace-nowrap min-[346px]:pb-5 min-[346px]:leading-6",
            FOCUS,
          )}
        >
          Back to today
        </button>
      )}
    </span>
  );
}
