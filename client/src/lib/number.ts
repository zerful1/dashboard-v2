import type { Limit } from "@dashboard/shared";

/** A number typed into a field, or null; comma decimals ("1,5") are 1.5, never NaN. */
export function parseDecimal(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (s === "") return null;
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

/** Why a typed number won't be taken, or undefined. Not for an empty box, nor for a 0 that may be the start of 0.5. */
export function refusal(raw: string, limit: Limit, unit = ""): string | undefined {
  const n = parseDecimal(raw);
  if (raw.trim() === "" || numberIn(raw, limit) !== null || (n === 0 && limit.over)) return undefined;
  if (n === null) return "Numbers only";
  if (n > limit.max) return `Up to ${n0(limit.max)}${unit && ` ${unit}`}`;
  if (n < limit.min) return limit.over ? "Above 0" : `${limit.min} or more`;
  return "Whole numbers only";
}
