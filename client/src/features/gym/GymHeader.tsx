import { cn } from "@/lib/cn";
import { FOCUS } from "@/lib/focus";
import { Band } from "@/components/ui/Band";
import { DateEyebrow } from "@/components/ui/DateEyebrow";

/** The date and the day, each the control that changes it, and how much of the day is done. */
export function GymHeader({
  date,
  today,
  onDate,
  dayName,
  onPickDay,
  count,
  wide,
}: {
  date: string;
  /** The page's own. */
  today: string;
  onDate: (d: string) => void;
  dayName: string;
  onPickDay: () => void;
  /** Null when there is nothing to count, or it isn't known yet. */
  count: { done: number; of: number } | null;
  wide: boolean;
}) {
  // Back to today, beside the date, is the warning that sets will land on another day.
  const eyebrow = <DateEyebrow date={date} today={today} onDate={onDate} />;
  const day = (
    <h1 className={cn("place min-w-0 leading-none tracking-[-0.035em]", wide ? "text-[1.75rem] xl:text-4xl" : dayName.length > 9 ? "text-[32px]" : "text-[44px]")}>
      <button
        type="button"
        onClick={onPickDay}
        aria-haspopup="dialog"
        aria-label={`Training day: ${dayName}`}
        className={cn("inline-flex min-h-14 max-w-full items-center gap-3 rounded-sm text-left decoration-2 underline-offset-[6px] hover:underline", FOCUS)}
      >
        <span className={cn("[overflow-wrap:anywhere]", wide && "max-w-[36vw] truncate")}>{dayName}</span>
        <svg width="14" height="9" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="shrink-0">
          <path d="M1 1.5l5 5 5-5" />
        </svg>
      </button>
    </h1>
  );
  const done = count && (
    <p className={cn("figure shrink-0 whitespace-nowrap", wide ? "text-[72px]" : "text-[52px]")}>
      <span className="sr-only">
        {count.done} of {count.of} exercises done
      </span>
      <span aria-hidden="true">
        {count.done}
        <span className="text-muted"> / {count.of}</span>
      </span>
    </p>
  );

  if (wide) {
    return (
      <Band>
        <div className="flex flex-col items-end">
          {eyebrow}
          {day}
        </div>
        {done}
      </Band>
    );
  }
  return (
    // Close under the tabs, with room below for the start of the road.
    <header className="-mt-4 mb-4">
      {eyebrow}
      <div className="flex items-center justify-between gap-3">
        {day}
        {done}
      </div>
    </header>
  );
}
