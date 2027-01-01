import { Fragment, useState, type KeyboardEvent } from "react";
import { daysBetweenISO, shiftISO, weekdayInitial, type GridDay, type SessionSummary, type TrainingGrid as Grid } from "@dashboard/shared";
import { listDate, monthShort } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { plainKey } from "@/lib/plainKey";

const LABEL = "text-[13px] leading-none whitespace-nowrap text-muted";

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

/** The trained day an arrow leads to: up and down to the one before or after, left and right to the nearest a week away. */
export function trainedDay(days: readonly string[], from: string, key: string): string | undefined {
  const by = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[key];
  if (!by) return undefined;
  const [aim, off] = [shiftISO(from, by), (d: string) => Math.abs(daysBetweenISO(aim, d))];
  return days.filter((d) => (by < 0 ? d < from : d > from)).reduce<string | undefined>((best, d) => (best && off(best) <= off(d) ? best : d), undefined);
}

/** Twelve weeks at a glance, weeks as columns of dots; days trained in a row are joined. */
export function TrainingGrid({ grid, today, current, onOpen }: {
  grid: Grid<SessionSummary>;
  today: string;
  /** The day of the session being shown, ringed. */
  current: string | null;
  onOpen: (day: GridDay<SessionSummary>) => void;
}) {
  const months = monthLabels(grid.weeks);
  const trained = grid.weeks.flat().flatMap((d) => (d.sessions.length > 0 ? [d.date] : []));
  // One stop for Tab, or the filters under it are fifty presses away.
  const [on, setOn] = useState("");
  const stop = [on, current].find((d) => d && trained.includes(d)) ?? trained.at(-1);
  const onKeys = (e: KeyboardEvent<HTMLElement>) => {
    const to = trainedDay(trained, stop!, plainKey(e));
    if (!to) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus();
  };
  return (
    <div
      role="group"
      aria-label="Training, last 12 weeks"
      onKeyDown={onKeys}
      // minmax(0, …): a month's name is wider than its column, and must not widen it.
      className="-mr-1.5 grid grid-flow-col grid-cols-[1rem_repeat(12,minmax(0,1fr))] grid-rows-[22px_repeat(7,36px)] lg:grid-rows-[22px_repeat(7,clamp(34px,3vw,44px))]"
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
          <span aria-hidden="true" data-part="month" className={cn(LABEL, "flex", w === grid.weeks.length - 1 ? "justify-end" : "pl-1")}>
            {months[w]}
          </span>
          {week.map((day, i) =>
            day.sessions.length > 0 ? (
              <button
                key={day.date}
                type="button"
                data-day={day.date}
                tabIndex={day.date === stop ? 0 : -1}
                onFocus={() => setOn(day.date)}
                onClick={() => onOpen(day)}
                aria-current={current === day.date || undefined}
                aria-label={`${listDate(day.date, today)}, ${day.sessions.map((s) => s.day_name).join(" and ")}`}
                className="group relative grid place-items-center focus-visible:outline-hidden"
              >
                {(week[i + 1]?.sessions.length ?? 0) > 0 && <span aria-hidden="true" className="absolute top-1/2 left-1/2 -ml-[0.75px] h-full w-[1.5px] bg-muted" />}
                <span
                  aria-hidden="true"
                  className="relative z-10 size-[13px] rounded-full bg-accent outline-offset-[3px] outline-accent group-hover:outline group-focus-visible:outline-2 group-aria-current:outline-[1.5px] group-aria-current:outline-solid group-aria-current:group-focus-visible:outline-[3.5px]"
                />
              </button>
            ) : (
              <span key={day.date} aria-hidden="true" className="grid place-items-center">
                {!day.future && <span className={cn("rounded-full", day.date === today ? "relative z-10 size-[13px] border-[1.5px] border-accent bg-bg" : "size-1 bg-dim")} />}
              </span>
            ),
          )}
        </Fragment>
      ))}
    </div>
  );
}
