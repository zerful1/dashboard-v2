import { mondayOf, shiftISO } from "./date";
import type { SplitConfig } from "./splitRotation";

/** A run of days off, both ends included. */
export interface OffSpan {
  start_date: string;
  end_date: string;
}

/** The time off a day falls in, if any. */
export function timeOffOn<S extends OffSpan>(off: readonly S[], date: string): S | undefined {
  return off.find((o) => date >= o.start_date && date <= o.end_date);
}

/** How many days from `from` to `to` are off with nothing logged. A day off that was logged counts like any other. */
export function emptyDaysOff(off: readonly OffSpan[], from: string, to: string, logged: ReadonlySet<string>): number {
  if (off.length === 0) return 0;
  let n = 0;
  for (let d = from; d <= to; d = shiftISO(d, 1)) if (timeOffOn(off, d) && !logged.has(d)) n++;
  return n;
}

/** How many days of the week from `monday` ask for a habit: not the empty days off, nor the days before it was added. */
export function daysAsked(monday: string, ticks: ReadonlySet<string>, off: readonly OffSpan[], created: string): number {
  // A tick for a day before it was added says it had begun by then. An older week than either asks for all it can.
  const began = [created, ...ticks].sort()[0]!;
  const since = began > shiftISO(monday, 6) ? monday : began;
  return [0, 1, 2, 3, 4, 5, 6].map((i) => shiftISO(monday, i)).filter((d) => ticks.has(d) || (d >= since && !timeOffOn(off, d))).length;
}

/** Which days of `today`'s week ask for a session, Monday first: the split's training days, less days off not trained on. */
export function plannedDays(split: SplitConfig, today: string, off: readonly OffSpan[], trained: ReadonlySet<string>): boolean[] {
  const monday = mondayOf(today);
  return split.week.map((slot, i) => {
    const date = shiftISO(monday, i);
    return slot !== "rest" && (trained.has(date) || !timeOffOn(off, date));
  });
}
