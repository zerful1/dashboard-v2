import type { ActivityLevel, Sex } from "../../types";
import { linearTrend } from "../trend";
import { daysBetweenISO } from "../date";
import { estimateTDEE } from "./tdee";

export const TDEE_WINDOW_DAYS = 28;
export const MIN_WEIGH_INS = 7;
/** The least days from the first weigh-in to the last. Half a kilo of water in a single week, taken for a trend, moves the
 *  estimate by several hundred kcal. */
export const MIN_WEIGH_IN_SPAN = 13;

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very: 1.725,
  extra: 1.9,
};

/** Maintenance kcal from Mifflin-St Jeor BMR x activity. A population formula: a starting point only. */
export function mifflinStJeor(i: {
  weightKg: number;
  heightCm: number;
  age: number;
  sex: Sex;
  activity: ActivityLevel;
}): number {
  const bmr = 10 * i.weightKg + 6.25 * i.heightCm - 5 * i.age + (i.sex === "male" ? 5 : -161);
  return Math.round(bmr * ACTIVITY_FACTORS[i.activity]);
}

/** Kg change from a least-squares fit over DAYS (not position), so a one-day water swing barely moves it. */
export function trendWeightChange(
  weights: { date: string; weight_kg: number }[],
  windowStart: string,
  windowDays: number,
): number | null {
  if (weights.length < MIN_WEIGH_INS) return null;
  const dates = weights.map((w) => w.date).sort();
  if (daysBetweenISO(dates[0]!, dates[dates.length - 1]!) < MIN_WEIGH_IN_SPAN) return null;
  const { slope } = linearTrend(
    weights.map((w) => ({ x: daysBetweenISO(windowStart, w.date), y: w.weight_kg })),
  );
  return slope * windowDays;
}

/** A day under this share of the usual one was only partly logged: breakfast went in, and nothing after it. */
export const SHORT_DAY_SHARE = 0.5;

/** Each whole day's kcal, and how many days were too short to count. Four breakfasts taken for days pull a month's average down by 350 kcal. */
export function wholeDays(entries: { date: string; calories: number }[]): { kcal: number[]; short: number } {
  const byDay = new Map<string, number>();
  for (const e of entries) byDay.set(e.date, (byDay.get(e.date) ?? 0) + Number(e.calories));
  const totals = [...byDay.values()].sort((a, b) => a - b);
  // The middle day, the higher of the two when there are two: the short ones may be half of the first few.
  const usual = totals[Math.floor(totals.length / 2)] ?? 0;
  const kcal = totals.filter((t) => t >= usual * SHORT_DAY_SHARE);
  return { kcal, short: totals.length - kcal.length };
}

/** The your-data TDEE estimate over [windowStart, windowEnd]: the average of the WHOLE days logged. */
export function tdeeFromLog(i: {
  entries: { date: string; calories: number }[];
  weights: { date: string; weight_kg: number }[];
  windowStart: string;
  windowEnd: string;
}): { kcal: number; daysLogged: number; weighIns: number } | null {
  const inWindow = (d: string) => d >= i.windowStart && d <= i.windowEnd;
  const entries = i.entries.filter((e) => inWindow(e.date));
  const weights = i.weights.filter((w) => inWindow(w.date));

  const { kcal: whole } = wholeDays(entries);
  const daysLogged = whole.length;
  if (daysLogged === 0) return null;

  const days = daysBetweenISO(i.windowStart, i.windowEnd) + 1;
  const change = trendWeightChange(weights, i.windowStart, days);
  if (change === null) return null;

  const total = whole.reduce((s, k) => s + k, 0);
  const kcal = estimateTDEE({
    avgDailyIntake: total / daysLogged,
    weightChangeKg: change,
    days,
    daysWithFood: daysLogged,
  });
  return kcal === null ? null : { kcal, daysLogged, weighIns: weights.length };
}

/** The range an adaptive estimate must fall in to be shown. */
export const ADAPTIVE_TDEE_MIN = 1200;
export const ADAPTIVE_TDEE_MAX = 5000;
/** How far from the formula estimate it may stray, when there is one. */
export const ADAPTIVE_TDEE_MAX_DRIFT = 0.3;

/** Whether an adaptive estimate is believable; out of range or far from the formula, show the formula. */
export function plausibleAdaptive(kcal: number, formulaKcal: number | null): boolean {
  if (kcal < ADAPTIVE_TDEE_MIN || kcal > ADAPTIVE_TDEE_MAX) return false;
  return formulaKcal === null || Math.abs(kcal - formulaKcal) <= formulaKcal * ADAPTIVE_TDEE_MAX_DRIFT;
}
