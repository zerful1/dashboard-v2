import { daysBetweenISO, rollingAverage, shiftISO, type BodyWeightEntry } from "@dashboard/shared";
import { spline } from "@/land/field";
import type { YearMap } from "../yearMap";

/** How wide a day is and how long a week, in the units everything here is measured in. */
export const ACROSS = 1.5;
export const ALONG = 1.7;
/** How high the year's own rise and fall is, and an ordinary day's step off it. */
const CLIMB = 5.5;
const BUMP = 1.55;

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The year as hills: a number for each day, in the map's own order. */
export interface Ground {
  weeks: number;
  /** The first day with anything on it, and today. */
  first: number;
  last: number;
  heights: readonly number[];
  /** The lie of the land without its bumps, week by week, for the camera to ride over. */
  calm: readonly number[];
  kilos: readonly number[];
  /** Kilos between two lines close up, as on the map. */
  step: number;
  off: readonly boolean[];
  trained: readonly boolean[];
}

/** Each number averaged with those up to `reach` either side, nearer ones counting for more. */
function smoothed(list: readonly number[], reach: number): number[] {
  return list.map((_, i) => {
    let sum = 0;
    let by = 0;
    for (let j = Math.max(0, i - reach); j <= Math.min(list.length - 1, i + reach); j++) {
      const weight = Math.exp(-(((j - i) / (reach * 0.4)) ** 2));
      sum += list[j]! * weight;
      by += weight;
    }
    return sum / by;
  });
}

export function groundFrom(map: YearMap): Ground {
  const { heights: kilos, weeks, step } = map;
  const [first, last] = [daysBetweenISO(map.start, map.first), daysBetweenISO(map.start, map.today)];
  // The long trend is kept low and each day's step off it raised, or a year's loss would be one long slope.
  const trend = smoothed(kilos, 30);
  const steps = kilos.map((kg, i) => kg - trend[i]!);
  const lived = steps.slice(first, last + 1);
  const usual = Math.max(0.05, Math.sqrt(lived.reduce((sum, s) => sum + s * s, 0) / lived.length));
  const low = Math.min(...trend);
  const range = Math.max(2, Math.max(...trend) - low);
  // A slip of the finger is no spire.
  const heights = trend.map((kg, i) => ((kg - low) / range) * CLIMB + clamp(steps[i]! / usual, -3, 3) * BUMP);
  const days = Array.from({ length: weeks * 7 }, (_, i) => i);
  const byWeek = Array.from({ length: weeks }, (_, w) => heights.slice(w * 7, w * 7 + 7).reduce((a, b) => a + b, 0) / 7);
  return {
    weeks,
    first,
    last,
    heights,
    calm: smoothed(byWeek, 5),
    kilos,
    step,
    off: days.map((i) => map.off.some((o) => i >= o.from && i <= o.to)),
    trained: days.map((i) => map.trained.has(i)),
  };
}

/** The land at weekday `u` and week `v`, both fractional. The day after a Sunday is the next Monday, so there is real ground past both edges. */
export function groundAt(days: readonly number[], u: number, v: number): number {
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = spline(u - i);
  const b = spline(v - j);
  let sum = 0;
  for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) sum += b[q]! * a[p]! * days[clamp((j + q - 1) * 7 + i + p - 1, 0, days.length - 1)]!;
  return sum;
}

/** The week a flight ends over: today in the middle of the view. */
export const weekOf = (day: number) => (day - 3) / 7;

/** The 7-day average on each day of the map, held from the last weigh-in; null before the first. */
export function averages(map: YearMap, weights: readonly Pick<BodyWeightEntry, "date" | "weight_kg">[]): (number | null)[] {
  const line = rollingAverage(weights.map((w) => ({ date: w.date, kg: w.weight_kg })));
  let next = 0;
  return Array.from({ length: map.weeks * 7 }, (_, i) => {
    const date = shiftISO(map.start, i);
    while (next < line.length && line[next]!.date <= date) next++;
    return next ? line[next - 1]!.kg : null;
  });
}
