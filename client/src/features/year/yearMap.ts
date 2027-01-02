import { daysBetweenISO, mondayOf, shiftISO, type BodyWeightEntry, type MonthPeak, type TimeOff, type WorkoutSession } from "@dashboard/shared";
import { joined, stepFor } from "@/land/field";

/** A year, and always the same week last year. */
const MOST_WEEKS = 53;
/** A new account's rows are this many, or its first week would fill the screen. */
const FEWEST_WEEKS = 12;

/** The year as land: a week per row and a weekday per column, days numbered from `start`. */
export interface YearMap {
  /** A Monday. */
  start: string;
  weeks: number;
  /** The first day with a weigh-in or a workout; nothing is drawn before it. */
  first: string;
  today: string;
  heights: number[];
  /** Kilos between two lines close up; the whole year takes twice as much. */
  step: number;
  trained: ReadonlySet<number>;
  peaks: (MonthPeak & { i: number })[];
  off: { from: number; to: number; reason: string | null }[];
}

/** The day the map's figures are fetched from: the January before its first row, so a year's count is of the whole year. */
export const yearStart = (today: string): string => `${shiftISO(mondayOf(today), -7 * (MOST_WEEKS - 1)).slice(0, 4)}-01-01`;

/** Null when there is nothing to draw yet. */
export function yearMap({ weights, sessions, peaks, timeOff, today }: {
  weights: readonly Pick<BodyWeightEntry, "date" | "weight_kg">[];
  sessions: readonly Pick<WorkoutSession, "date">[];
  peaks: readonly MonthPeak[];
  timeOff: readonly TimeOff[];
  today: string;
}): YearMap | null {
  const oldest = shiftISO(mondayOf(today), -7 * (MOST_WEEKS - 1));
  const logged = [...weights, ...sessions].map((e) => e.date).filter((d) => d >= oldest && d <= today);
  if (logged.length === 0) return null;
  const first = logged.reduce((a, b) => (b < a ? b : a));
  const weeks = Math.max(FEWEST_WEEKS, daysBetweenISO(mondayOf(first), mondayOf(today)) / 7 + 1);
  const start = shiftISO(mondayOf(today), -7 * (weeks - 1));
  const at = (date: string) => daysBetweenISO(start, date);
  const byDate = new Map(weights.map((w) => [w.date, w.weight_kg]));
  const heights = joined(Array.from({ length: weeks * 7 }, (_, i) => byDate.get(shiftISO(start, i)) ?? null));
  const from = at(first);
  const to = at(today);
  return {
    start,
    weeks,
    first,
    today,
    heights,
    step: Math.max(0.05, stepFor(heights.slice(from - (from % 7)))),
    trained: new Set(sessions.map((s) => at(s.date)).filter((i) => i >= 0 && i <= to)),
    peaks: peaks.map((p) => ({ ...p, i: at(p.date) })).filter((p) => p.i >= 0 && p.i <= to),
    off: timeOff
      .map((o) => ({ from: Math.max(from, at(o.start_date)), to: Math.min(to, at(o.end_date)), reason: o.reason }))
      .filter((o) => o.from <= o.to),
  };
}

/** Enough to fly over: weigh-ins for the hills to be made of, three weeks of land, and a device that can draw them. */
export const canFly = (map: YearMap, weights: readonly Pick<BodyWeightEntry, "date">[]): boolean =>
  "WebGL2RenderingContext" in window && daysBetweenISO(map.first, map.today) >= 21 && weights.filter((w) => w.date >= map.start).length >= 5;

/** The column (Monday 0) and row (this week 0) of a day. */
export function spot(map: YearMap, date: string): { col: number; row: number } {
  const i = daysBetweenISO(map.start, date);
  return { col: i % 7, row: map.weeks - 1 - Math.floor(i / 7) };
}

/** The day at a column and row, kept to the days there are. */
export function dayAt(map: YearMap, col: number, row: number): string {
  const c = Math.max(0, Math.min(6, col));
  const r = Math.max(0, Math.min(map.weeks - 1, row));
  return within(map, shiftISO(map.start, (map.weeks - 1 - r) * 7 + c));
}

export const within = (map: YearMap, date: string): string => (date < map.first ? map.first : date > map.today ? map.today : date);

/** The first of each month on the map, with its row. */
export function monthStarts(map: YearMap): { date: string; col: number; row: number }[] {
  const out: { date: string; col: number; row: number }[] = [];
  for (let d = map.first; d <= map.today; d = shiftISO(d, 1)) if (d.endsWith("-01")) out.push({ date: d, ...spot(map, d) });
  return out;
}

/** Where each month's name goes down a map this tall. The newest and the oldest are kept on it, clear of the line along its
 *  top, and left out if that runs them into the one beside. */
export function monthLabels(map: YearMap, h: number): { date: string; at: number }[] {
  const labels = monthStarts(map).map(({ date, row }) => ({ date, at: Math.max(10, Math.min((row + 0.5) * (h / map.weeks), h - 8)) }));
  const clear = (a?: { at: number }, b?: { at: number }) => !a || !b || a.at - b.at >= 14;
  return labels.filter((l, i) => (i > 0 || clear(l, labels[1])) && (i < labels.length - 1 || clear(labels[i - 1], l)));
}
