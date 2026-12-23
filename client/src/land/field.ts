import { mondayOf, shiftISO, type BodyWeightEntry } from "@dashboard/shared";

/** The land shows this many weeks of weigh-ins; more would pack its lines solid. */
export const LAND_WEEKS = 17;
const DAYS = LAND_WEEKS * 7;
/** Below this many weigh-ins there is no shape to draw, so the stand-in is used whole. */
const FEWEST = 5;

/** Weigh-ins as ground: a week per row and a weekday per column, the oldest week first. */
export interface Land {
  /** Kilos (invented before `firstWeek`), one per day. */
  heights: number[];
  /** Kilos between two ordinary lines; every tenth line is heavy. */
  step: number;
  /** The first week with a real weigh-in; no weight may be written on the land before it. */
  firstWeek: number;
}

/** Hills for an account with nothing to draw from yet. Fixed, so the land never changes between visits. */
const standIn = (i: number): number => {
  const w = i / 7;
  const d = i % 7;
  return (
    1.5 * Math.sin(w * 0.42 + 0.6) + 0.5 * Math.sin(w * 1.15 + d * 0.7) + 0.35 * Math.sin(d * 1.3 - w * 0.5 + 1) +
    0.22 * Math.sin(w * 2.3 + d * 1.9) - w * 0.12
  );
};

const STEPS = [0.01, 0.02, 0.05, 0.1, 0.2];
/** How far an average neighbour lies above or below, in lines: the density the design was drawn at. */
const LINES_APART = 7.4;

/** The line spacing that gives any account's land the same density. */
function stepFor(h: readonly number[]): number {
  let sum = 0;
  let n = 0;
  h.forEach((v, i) => {
    // The day after, unless it starts a new row, and the same day a week on.
    for (const j of i % 7 < 6 ? [i + 1, i + 7] : [i + 7]) {
      if (j >= h.length) continue;
      sum += Math.abs(v - h[j]!);
      n += 1;
    }
  });
  const want = Math.log(Math.max(1e-4, sum / n) / LINES_APART);
  return STEPS.reduce((a, b) => (Math.abs(Math.log(b) - want) < Math.abs(Math.log(a) - want) ? b : a));
}

/** The land for the weeks up to today; days between weigh-ins are joined by a straight slope. */
export function landFrom(entries: readonly Pick<BodyWeightEntry, "date" | "weight_kg">[], today: string): Land {
  const start = shiftISO(mondayOf(today), -7 * (LAND_WEEKS - 1));
  const byDate = new Map(entries.map((e) => [e.date, e.weight_kg]));
  const heights: number[] = [];
  const known: number[] = [];
  for (let i = 0; i < DAYS; i++) {
    const kg = byDate.get(shiftISO(start, i));
    heights.push(kg ?? 0);
    if (kg !== undefined) known.push(i);
  }
  if (known.length < FEWEST) {
    const flat = heights.map((_, i) => standIn(i));
    return { heights: flat, step: stepFor(flat), firstWeek: LAND_WEEKS };
  }
  const first = known[0]!;
  const last = known[known.length - 1]!;
  for (let i = 0; i < first; i++) heights[i] = heights[first]! + standIn(i) - standIn(first);
  for (let i = last + 1; i < DAYS; i++) heights[i] = heights[last]!;
  known.slice(1).forEach((b, k) => {
    const a = known[k]!;
    for (let i = a + 1; i < b; i++) heights[i] = heights[a]! + ((heights[b]! - heights[a]!) * (i - a)) / (b - a);
  });
  return { heights, step: stepFor(heights.slice(first)), firstWeek: Math.ceil(first / 7) };
}

/** A cubic B-spline's four weights at t: smooth enough that a contour never shows the grid under it. */
const spline = (t: number): [number, number, number, number] => [
  (1 - t) ** 3 / 6,
  (3 * t ** 3 - 6 * t * t + 4) / 6,
  (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6,
  t ** 3 / 6,
];
const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v));

/** The height at weekday `u` and week `v`, both fractional; past the edge the last day carries on. */
export function heightAt(land: Land, u: number, v: number): number {
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = spline(u - i);
  const b = spline(v - j);
  let sum = 0;
  for (let q = 0; q < 4; q++) {
    const row = clamp(j + q - 1, LAND_WEEKS - 1) * 7;
    for (let p = 0; p < 4; p++) sum += b[q]! * a[p]! * land.heights[row + clamp(i + p - 1, 6)]!;
  }
  return sum;
}
