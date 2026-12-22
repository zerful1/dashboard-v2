import { Fragment } from "react";
import type { GridDay, SessionSummary, TrainingGrid as Grid } from "@dashboard/shared";
import { listDate, monthShort, weekdayInitial } from "@/lib/dates";
import { cn } from "@/lib/cn";

const LABEL = "text-[10px] leading-none text-muted";

/** Each column's month label: over the week holding its 1st, and over the first column for the month it starts in. */
export function monthLabels(weeks: Pick<GridDay, "date" | "future">[][]): (string | null)[] {
  const labels = weeks.map((week) => {
    const first = week.find((d) => d.date.endsWith("-01") && !d.future);
    return first ? monthShort(first.date) : null;
  });
  // A month starting in the next column leaves no room for the one ending in the first.
  if (labels[0] === null && !labels[1]) labels[0] = monthShort(weeks[0]![0]!.date);
  return labels;
}

/** Twelve weeks at a glance, weeks as columns; a trained day is a small white square (a done mark). */
export function TrainingGrid({ grid, today, onOpen }: {
  grid: Grid<SessionSummary>;
  today: string;
  onOpen: (day: GridDay<SessionSummary>) => void;
}) {
  const months = monthLabels(grid.weeks);
  return (
    <div
      role="group"
      aria-label="Training, last 12 weeks"
      // minmax(0, …): a month's name is wider than its column at 320 px, and must not widen it.
      className="mt-3 grid max-w-xs grid-flow-col grid-cols-[auto_repeat(12,minmax(0,1fr))] grid-rows-[auto_repeat(7,auto)] gap-1.5"
    >
      {/* The labels are hidden from screen readers: each trained day names its own date. */}
      <span aria-hidden="true" />
      {grid.weeks[0]!.map((day) => (
        <span key={day.date} aria-hidden="true" data-part="weekday" className={cn(LABEL, "self-center")}>
          {weekdayInitial(day.date)}
        </span>
      ))}
      {grid.weeks.map((week, w) => (
        <Fragment key={week[0]!.date}>
          {/* The last column's name runs left, not past the grid's edge. */}
          <span aria-hidden="true" data-part="month" className={cn(LABEL, "flex h-2.5 whitespace-nowrap", w === grid.weeks.length - 1 && "justify-end")}>
            {months[w]}
          </span>
          {week.map((day) =>
            day.sessions.length > 0 ? (
              <button
                key={day.date}
                type="button"
                onClick={() => onOpen(day)}
                aria-label={`${listDate(day.date, today)}, ${day.sessions.map((s) => s.day_name).join(" and ")}`}
                className="aspect-square rounded-[3px] bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              />
            ) : (
              <span key={day.date} aria-hidden="true" className={cn("aspect-square rounded-[3px]", !day.future && "border border-edge")} />
            ),
          )}
        </Fragment>
      ))}
    </div>
  );
}
