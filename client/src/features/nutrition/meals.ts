import { rowSum, type FoodLogEntry } from "@dashboard/shared";

export type Meal = "Breakfast" | "Lunch" | "Snacks" | "Dinner";

/** Each meal's first hour, in the day's order: Snacks sits between Lunch and Dinner. */
const STARTS: { meal: Meal; from: number }[] = [
  { meal: "Breakfast", from: 0 },
  { meal: "Lunch", from: 11 },
  { meal: "Snacks", from: 15 },
  { meal: "Dinner", from: 17 },
];

export interface MealGroup {
  meal: Meal;
  entries: FoodLogEntry[];
  kcal: number;
}

const mealOf = (hour: number): Meal => [...STARTS].reverse().find((s) => hour >= s.from)?.meal ?? "Breakfast";

/** The meal an instant falls in, by the device's clock. */
export const mealAt = (iso: string): Meal => mealOf(new Date(iso).getHours());

/** "Time, dinner": the clock decides the meal, so the box for one says which. */
export const timeLabel = (time: string): string => (time ? `Time, ${mealOf(Number(time.slice(0, 2))).toLowerCase()}` : "Time");

/** Milliseconds since local midnight, by the clock on the wall. */
function clockMs(iso: string): number {
  const d = new Date(iso);
  return ((d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds()) * 1000 + d.getMilliseconds();
}

/** The day's entries by meal, empty meals left out. By clock time, since a past day's food was logged on a later date. */
export function groupByMeal(entries: FoodLogEntry[]): MealGroup[] {
  const sorted = [...entries].sort((a, b) => clockMs(a.logged_at) - clockMs(b.logged_at));
  return STARTS.map(({ meal }) => {
    const own = sorted.filter((e) => mealAt(e.logged_at) === meal);
    return { meal, entries: own, kcal: rowSum(own.map((e) => e.calories)) };
  }).filter((g) => g.entries.length > 0);
}

/** "08:05": an instant as a time input holds it, or "" when it can't be read. */
export function clockOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** The instant of a device-local "HH:MM" on a YYYY-MM-DD. */
export function instantOn(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y!, m! - 1, d!, hh!, mm!).toISOString();
}
