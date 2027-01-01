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

/** "+0.4 kg a week", and "+0.06" for a slow one: as +0.1 it stood beside a goal date twice as far off as that would take. */
export const rateText = (kgPerWeek: number): string => `${signed(kgPerWeek, Math.abs(kgPerWeek) < 0.2 ? 2 : 1)} kg a week`;

/** "+6%", or null when either week is 0: nothing to compare. */
export function percentChange(current: number, previous: number): string | null {
  if (!previous || !current) return null;
  return `${signed(((current - previous) / previous) * 100, 0)}%`;
}
