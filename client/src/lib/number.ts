import { round1, type Limit } from "@dashboard/shared";

/** "1,650" as the app writes it. Three figures after the comma, or it is a decimal; "0,125" is one too. */
const THOUSANDS = /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/;

/** A number typed into a field, or null; comma decimals ("1,5") are 1.5, never NaN. */
export function parseDecimal(raw: string): number | null {
  const typed = raw.trim();
  const s = THOUSANDS.test(typed) ? typed.replace(/,/g, "") : typed.replace(",", ".");
  // Number() reads "0x50" as 80, and "1e3" as a thousand.
  if (!/^[-+]?[\d.]+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** The typed number, or null when it is missing or refused. */
export function numberIn(raw: string, limit: Limit): number | null {
  const n = parseDecimal(raw);
  if (n === null || n > limit.max || n < limit.min || (limit.over && n === limit.min)) return null;
  return limit.whole && !Number.isInteger(n) ? null : n;
}

/** A whole number as it is written everywhere: "1,650". */
export const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");

/** The word for that many: "set", "sets". */
export const noun = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

/** "1 set", "3 sets". */
export const plural = (n: number, one: string, many?: string) => `${n} ${noun(n, one, many)}`;

/** What a list has left once it is searched, said out loud: only the screen shows it. */
export const foundOf = (n: number, what: string): string => (n === 0 ? "No matches" : `${plural(n, what)} found`);

/** "Wed", "Wed and Sun", "Wed, Sat and Sun". */
export const listed = (words: string[]) => [words.slice(0, -1).join(", "), ...words.slice(-1)].filter(Boolean).join(" and ");

/** A body weight as it is written everywhere: "80.1". toFixed alone gives 80.05 as 80.0, beside its own average of 80.1. */
export const kg1 = (kg: number) => round1(kg).toFixed(1);

/** Why a typed number won't be taken, or undefined. Not for an empty box, nor for a 0 that may be the start of 0.5. */
export function refusal(raw: string, limit: Limit, unit = ""): string | undefined {
  const n = parseDecimal(raw);
  if (raw.trim() === "" || numberIn(raw, limit) !== null || (n === 0 && limit.over)) return undefined;
  if (n === null) return "Numbers only";
  if (n > limit.max) return `Up to ${n0(limit.max)}${unit && ` ${unit}`}`;
  if (n < limit.min) return limit.over ? "Above 0" : `${limit.min} or more`;
  return "Whole numbers only";
}
