import { parseDecimal } from "@/lib/number";

/** A typed weigh-in as kg, or null when it can't be saved (not 0 < x < 500); one rule for Weight and Home. */
export function parseWeighIn(raw: string): number | null {
  // Not parseFloat: it reads "80,4" as 80, a wrong weigh-in saved without a word.
  const kg = parseDecimal(raw);
  return kg !== null && kg > 0 && kg < 500 ? kg : null;
}
