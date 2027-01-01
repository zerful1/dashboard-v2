import type { Goal } from "../../types";
import { daysBetweenISO, mondayOf, shiftISO } from "../date";
import { linearTrend, trendPoint, trendTone } from "../trend";
import { round1 } from "../round";
import { weightAverage } from "../weight";

export interface ProjectionPoint {
  date: string;
  value: number;
}

export type Projection =
  | { goalId: string; status: "projected"; date: string; ratePerWeek: number; current: number }
  | { goalId: string; status: "reached"; current: number }
  | { goalId: string; status: "not-enough-data"; have: number; need: number }
  | { goalId: string; status: "stale" }
  | { goalId: string; status: "away" | "flat"; ratePerWeek: number; current: number }
  | { goalId: string; status: "over-a-year"; ratePerWeek: number; current: number };

/** The thresholds. Lifts need 6 sessions, not 14. */
export const PROJECTION_RULES = {
  weight: { windowDays: 56, minPoints: 14, flatPerWeek: 0.05 },
  lift: { windowDays: 84, minPoints: 6, flatPerWeek: 0.1 },
} as const;


/** Under the kind's threshold either way: one test, so the rate, composition and projection lines agree. */
export function isFlatRate(kind: Goal["kind"], ratePerWeek: number): boolean {
  return Math.abs(ratePerWeek) < PROJECTION_RULES[kind].flatPerWeek;
}

/** The least-squares line a projection draws on, or why there is none. `slope` is per day and `onLine` is where the line
 *  is today. `current` is where the goal stands, on the figure the screens show: a weight's 7-day average, a lift's heaviest set. */
export type TrendFit =
  | { status: "fit"; ratePerWeek: number; current: number; onLine: number; slope: number }
  | { status: "not-enough-data"; have: number; need: number }
  /** No weigh-in in the last 7 days: the line carried on to today is a weight nobody measured. */
  | { status: "stale" };

/** A kind's window: after `today - windowDays`, up to and including today, oldest first. */
function inWindow(kind: Goal["kind"], points: ProjectionPoint[], today: string): ProjectionPoint[] {
  const from = shiftISO(today, -PROJECTION_RULES[kind].windowDays);
  return points
    .filter((p) => p.date > from && p.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** The projection's rate on its own, so Weight, Home and Insights share one definition. */
export function trendFit(kind: Goal["kind"], points: ProjectionPoint[], today: string): TrendFit {
  const rule = PROJECTION_RULES[kind];
  const window = inWindow(kind, points, today);
  if (window.length < rule.minPoints) {
    return { status: "not-enough-data", have: window.length, need: rule.minPoints };
  }
  const first = window[0]!.date;
  const line = linearTrend(window.map((p) => ({ x: daysBetweenISO(first, p.date), y: p.value })));
  const onLine = trendPoint(daysBetweenISO(first, today), line);
  // The line can be past a target that nothing on the screen has reached, by a weigh-in or a set.
  const current =
    kind === "lift"
      ? Math.max(...window.map((p) => p.value))
      : weightAverage(window.map((p) => ({ date: p.date, kg: p.value })), shiftISO(today, -6), today);
  if (current === null) return { status: "stale" };
  return { status: "fit", ratePerWeek: line.slope * 7, current, onLine, slope: line.slope };
}

/** How near its target a goal to stay put counts as met: a 7-day average moves by a few hundred grams on its own. */
export const HOLD_KG = 0.5;

/** Which way a weight goal points: from its start to its target, or from today's figure with no start. A goal set at the
 *  weight itself is to stay there, so it points back once the weight has left it, and nowhere (0) while it hasn't. */
function goalDirection(goal: Pick<Goal, "target_kg" | "start_kg">, current: number): number {
  if (goal.start_kg === null || goal.start_kg !== goal.target_kg) return Math.sign(goal.target_kg - (goal.start_kg ?? current));
  // In tenths, as shown: 80.5 − 80 is a hair over half a kilo.
  return Math.abs(round1(goal.target_kg - current)) <= HOLD_KG ? 0 : Math.sign(goal.target_kg - current);
}

/** At or past the target, or still at a weight meant to be kept: one rule for "reached". */
export function weightGoalReached(goal: Pick<Goal, "target_kg" | "start_kg">, current: number): boolean {
  const direction = goalDirection(goal, current);
  return direction === 0 || (direction < 0 ? current <= goal.target_kg : current >= goal.target_kg);
}

/** Green toward the goal, neutral once reached; one rule for the rate and composition lines. */
export function rateTone(
  fit: { current: number; ratePerWeek: number },
  goal: Pick<Goal, "target_kg" | "start_kg"> | null,
): "good" | "neutral" {
  if (goal !== null && weightGoalReached(goal, fit.current)) return "neutral";
  return trendTone(fit.current - fit.ratePerWeek, fit.current, goal?.target_kg ?? null);
}

/** How far from the goal's start to its target, 0 to 1; null when either end or the current value is unknown.
 *  Behind the start is 0, and only a reached goal is full. */
export function goalProgress(goal: Pick<Goal, "kind" | "target_kg" | "start_kg">, p: Projection): number | null {
  if (goal.start_kg === null) return null;
  if (p.status === "reached") return 1;
  // A target lifted before: there is no way there from a start past it, and it would read as 99% done.
  if (goal.kind === "lift" && goal.start_kg >= goal.target_kg) return null;
  if (p.status === "not-enough-data" || p.status === "stale" || goal.start_kg === goal.target_kg) return null;
  const share = (p.current - goal.start_kg) / (goal.target_kg - goal.start_kg);
  // However close: 99.6% must not read as the whole way.
  return Math.min(Math.max(share, 0), 0.99);
}

/** When a goal is reached at the current rate, or that it can't be said: a wrong date is worse than none. */
export function projectGoal(
  goal: Pick<Goal, "id" | "kind" | "target_kg" | "start_kg">,
  points: ProjectionPoint[],
  today: string,
): Projection {
  // Reaching a lift goal is a fact (a set at the target), so it needs no minimum sessions.
  const window = inWindow(goal.kind, points, today);
  if (goal.kind === "lift" && window.some((p) => p.value >= goal.target_kg)) {
    return { goalId: goal.id, status: "reached", current: Math.max(...window.map((p) => p.value)) };
  }
  const fit = trendFit(goal.kind, points, today);
  if (fit.status === "not-enough-data") {
    return { goalId: goal.id, status: "not-enough-data", have: fit.have, need: fit.need };
  }
  if (fit.status === "stale") return { goalId: goal.id, status: "stale" };

  const { ratePerWeek, slope, current } = fit;
  const target = goal.target_kg;

  const direction = goal.kind === "lift" ? 1 : goalDirection(goal, current);
  const reached = goal.kind === "weight" && weightGoalReached(goal, current);
  if (reached) return { goalId: goal.id, status: "reached", current };
  if (isFlatRate(goal.kind, ratePerWeek)) return { goalId: goal.id, status: "flat", ratePerWeek, current };
  if (Math.sign(ratePerWeek) !== direction) return { goalId: goal.id, status: "away", ratePerWeek, current };

  // The line can be past a target not reached yet: that reads as "this week", not the past.
  const days = Math.max(0, Math.ceil((target - fit.onLine) / slope));
  if (days > 365) return { goalId: goal.id, status: "over-a-year", ratePerWeek, current };
  return { goalId: goal.id, status: "projected", date: mondayOf(shiftISO(today, days)), ratePerWeek, current };
}
