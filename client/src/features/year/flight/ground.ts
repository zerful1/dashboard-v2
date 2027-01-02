import { daysBetweenISO, shiftISO, weightAverage, type BodyWeightEntry } from "@dashboard/shared";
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
  /** Counted from a heavy line near them: the chip's numbers are too coarse for a tenth of 85 kilos. */
  kilos: readonly number[];
  /** How many sheets of card up each day is, one to every fine line of the map. */
  sheets: readonly number[];
  /** How thick a sheet is. */
  thick: number;
  /** Kilos between two lines close up, as on the map. */
  step: number;
  off: readonly boolean[];
  trained: readonly boolean[];
  /** The days with a record, for the flight to pass by. */
  peaks: readonly number[];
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
  const { weeks, step } = map;
  const base = Math.round(map.heights[0]! / (step * 20)) * step * 20;
  const kilos = map.heights.map((kg) => kg - base);
  const [first, last] = [daysBetweenISO(map.start, map.first), daysBetweenISO(map.start, map.today)];
  // The long trend is kept low and each day's step off it raised, or a year's loss would be one long slope.
  let [trend, near, usual] = [kilos, kilos, 0];
  // A slip of the finger is no spire, and doesn't flatten the rest of the year: each time round it counts for less.
  for (let pass = 0; pass < 5; pass++) {
    trend = smoothed(near, 30);
    const steps = near.map((kg, i) => kg - trend[i]!);
    const lived = steps.slice(first, last + 1);
    // Never taken for less than a scale and a glass of water make: a weight that hardly moves is low land, not a field of blocks.
    usual = Math.max(0.15, Math.sqrt(lived.reduce((sum, s) => sum + s * s, 0) / lived.length));
    near = trend.map((kg, i) => kg + clamp(steps[i]!, -3 * usual, 3 * usual));
  }
  const low = Math.min(...trend);
  const range = Math.max(2, Math.max(...trend) - low);
  const thick = (BUMP * step) / usual;
  // All a hair up, or level land that lies on a line would be on two sheets at once.
  const sheets = near.map((kg) => kg / step + 1e-3);
  const heights = trend.map((kg, i) => ((kg - low) / range) * CLIMB + thick * (sheets[i]! - kg / step));
  const days = Array.from({ length: weeks * 7 }, (_, i) => i);
  const byWeek = Array.from({ length: weeks }, (_, w) => heights.slice(w * 7, w * 7 + 7).reduce((a, b) => a + b, 0) / 7);
  return {
    weeks,
    first,
    last,
    heights,
    calm: smoothed(byWeek, 5),
    kilos,
    sheets,
    thick,
    step,
    off: days.map((i) => map.off.some((o) => i >= o.from && i <= o.to)),
    trained: days.map((i) => map.trained.has(i)),
    peaks: map.peaks.map((p) => p.i),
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

/** The mean of the 7 days ending on each day of the map, as Weight gives it: null where none of them was weighed. */
export function averages(map: YearMap, weights: readonly Pick<BodyWeightEntry, "date" | "weight_kg">[]): (number | null)[] {
  const points = weights.map((w) => ({ date: w.date, kg: w.weight_kg }));
  return Array.from({ length: map.weeks * 7 }, (_, i) => weightAverage(points, shiftISO(map.start, i - 6), shiftISO(map.start, i)));
}
