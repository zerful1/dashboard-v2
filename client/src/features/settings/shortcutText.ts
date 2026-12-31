import type { Goal, NutritionTarget, SplitConfig, TimeOff } from "@dashboard/shared";
import { dayMonth, rangeLabel } from "@/lib/dates";
import { n0, plural } from "@/lib/number";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "Wed", "Wed and Sun", "Wed, Sat and Sun". */
const listed = (words: string[]) => [words.slice(0, -1).join(", "), ...words.slice(-1)].filter(Boolean).join(" and ");

/** "5 days, rest Wed and Sun": the week's training days, and its rest days by name. */
export function splitText(split: SplitConfig): string {
  const rest = split.week.flatMap((slot, i) => (slot === "rest" ? [WEEKDAYS[i]!] : []));
  const days = plural(split.week.length - rest.length, "day");
  return rest.length ? `${days}, rest ${listed(rest)}` : days;
}

/** "2,402 kcal, 180 g protein", or "Not set". */
export function targetText(t: NutritionTarget | null): string {
  return t ? `${n0(t.calories)} kcal, ${n0(t.protein_g)} g protein` : "Not set";
}

/** "78 kg, 1 lift": the weight goal, then how many lift goals. */
export function goalsText(goals: Goal[]): string {
  const weight = goals.find((g) => g.kind === "weight");
  const lifts = goals.filter((g) => g.kind === "lift").length;
  const parts = [weight && `${weight.target_kg} kg`, lifts > 0 && plural(lifts, "lift")].filter(Boolean);
  return parts.length ? parts.join(", ") : "Not set";
}

/** "4–11 Jan": the days off now, or the next ones booked. */
export function timeOffText(off: TimeOff[], today: string): string {
  const next = off.filter((o) => o.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  if (!next) return "None booked";
  return next.start_date === next.end_date ? dayMonth(next.start_date, today) : rangeLabel(next.start_date, next.end_date, today);
}

export function habitsText(n: number): string {
  return n === 0 ? "No habits" : plural(n, "habit");
}
