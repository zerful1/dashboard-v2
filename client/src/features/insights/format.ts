import { mondayOf, shiftISO } from "@dashboard/shared";

/** The Monday of the week before the one holding `today`. */
export function lastFullWeek(today: string): string {
  return shiftISO(mondayOf(today), -7);
}

/** "+0.8", "−0.4" (a real minus sign), "0.0". */
export function signed(n: number, digits: number): string {
  const text = Math.abs(n).toFixed(digits);
  if (Number(text) === 0) return text;
  return `${n > 0 ? "+" : "−"}${text}`;
}

/** "+6%", or null when either week is 0: nothing to compare. */
export function percentChange(current: number, previous: number): string | null {
  if (!previous || !current) return null;
  return `${signed(((current - previous) / previous) * 100, 0)}%`;
}
