import { mondayOf, shiftISO } from "./date";
import { wholeWeeks } from "./muscles";
import { emptyDaysOff, type OffSpan } from "./timeOff";
import type { WorkoutSession } from "../types";

export type SessionRef = Pick<WorkoutSession, "id" | "date" | "day_name">;

export interface GridDay<S extends SessionRef = SessionRef> {
  date: string;
  /** After today: drawn blank. */
  future: boolean;
  sessions: S[];
}

export interface TrainingGrid<S extends SessionRef = SessionRef> {
  /** 12 Monday-first weeks, oldest first; each holds Monday to Sunday. */
  weeks: GridDay<S>[][];
  /** Distinct trained days a week over the last `over` weeks, to one decimal. Days off not trained on are left out. */
  perWeek: number;
  /** 12, or a new account's whole weeks so far, and never none. */
  over: number;
}

export const GRID_WEEKS = 12;

/** The first date the grid reads, and the average unless the account is newer: the start of the 84 days ending today. */
export function gridSince(today: string): string {
  return shiftISO(today, -(GRID_WEEKS * 7 - 1));
}

/** History's 12-week grid. The current week is the last column. `first`: the first session ever, or null when that is before the grid. */
export function trainingGrid<S extends SessionRef>(
  sessions: S[],
  today: string,
  off: readonly OffSpan[] = [],
  first: string | null = null,
): TrainingGrid<S> {
  const firstMonday = shiftISO(mondayOf(today), -(GRID_WEEKS - 1) * 7);
  const byDate = new Map<string, S[]>();
  for (const s of sessions) {
    const day = byDate.get(s.date);
    if (day) day.push(s);
    else byDate.set(s.date, [s]);
  }
  const weeks = Array.from({ length: GRID_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = shiftISO(firstMonday, w * 7 + d);
      const future = date > today;
      return { date, future, sessions: future ? [] : (byDate.get(date) ?? []) };
    }),
  );
  const over = first ? Math.max(1, wholeWeeks(first, today, GRID_WEEKS)) : GRID_WEEKS;
  const since = shiftISO(today, 1 - over * 7);
  const trained = new Set(sessions.filter((s) => s.date >= since && s.date <= today).map((s) => s.date));
  const days = over * 7 - emptyDaysOff(off, since, today, trained);
  return { weeks, perWeek: days ? Math.round((trained.size / days) * 70) / 10 : 0, over };
}
