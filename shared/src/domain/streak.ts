import { mondayOf, shiftISO } from "./date";
import { daysAsked, emptyDaysOff, timeOffOn, type OffSpan } from "./timeOff";

/** Time off: a day off with nothing done neither breaks a run nor adds to it, and a week holding one can't break it. */
type Skip = (date: string) => boolean;
const dayOff = (off: readonly OffSpan[]): Skip => (d) => !!timeOffOn(off, d);
const weekOff = (off: readonly OffSpan[], done: ReadonlySet<string>): Skip => (monday) => emptyDaysOff(off, monday, shiftISO(monday, 6), done) > 0;

/** Run of consecutive days ending today or yesterday; `today` is passed in, never read from the clock. */
export function calculateStreak(completedDates: string[], today: string, off: readonly OffSpan[] = []): number {
  // Future-dated entries must not manufacture a streak.
  return runTo(completedDates.filter(d => d <= today), today, 1, dayOff(off));
}

/** The run ending at `now` or one step before it, over dates `step` days apart. */
function runTo(dates: string[], now: string, step: number, skip: Skip): number {
  const met = new Set(dates);
  let streak = 0;
  // An unlogged today, or a week not met yet, is not yet a break.
  let d = met.has(now) ? now : shiftISO(now, -step);
  while (met.has(d) || skip(d)) {
    if (met.has(d)) streak++;
    d = shiftISO(d, -step);
  }
  return streak;
}

/** The longest run over dates `step` days apart. */
function longestRun(dates: string[], step: number, skip: Skip): number {
  let best = 0;
  let run = 0;
  let next = "";
  for (const d of [...new Set(dates)].sort()) {
    while (next && next < d && skip(next)) next = shiftISO(next, step);
    run = d === next ? run + 1 : 1;
    next = shiftISO(d, step);
    best = Math.max(best, run);
  }
  return best;
}

/** The Mondays of the weeks that met the target their row showed (weekTarget), nothing after `today`. */
function weeksMet(completedDates: string[], perWeek: number, today: string, off: readonly OffSpan[], created: string): string[] {
  const ticks = new Set(completedDates);
  const counts = new Map<string, number>();
  for (const d of completedDates) {
    if (d > today) continue;
    const monday = mondayOf(d);
    counts.set(monday, (counts.get(monday) ?? 0) + 1);
  }
  return [...counts].filter(([monday, n]) => n >= Math.min(perWeek, daysAsked(monday, ticks, off, created))).map(([monday]) => monday);
}

/** Days in a row for a daily habit (`perWeek` null), else Monday-to-Sunday weeks in a row that met it. `created`: the day it was added. */
export function habitStreak(completedDates: string[], perWeek: number | null, today: string, off: readonly OffSpan[] = [], created = ""): number {
  if (perWeek === null) return calculateStreak(completedDates, today, off);
  return runTo(weeksMet(completedDates, perWeek, today, off, created), mondayOf(today), 7, weekOff(off, new Set(completedDates)));
}

/** The longest habitStreak there has been, over the whole history. */
export function bestStreak(completedDates: string[], perWeek: number | null, today: string, off: readonly OffSpan[] = [], created = ""): number {
  if (perWeek !== null) return longestRun(weeksMet(completedDates, perWeek, today, off, created), 7, weekOff(off, new Set(completedDates)));
  return longestRun(completedDates.filter(d => d <= today), 1, dayOff(off));
}
