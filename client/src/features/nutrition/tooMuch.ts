import { LIMITS, type FoodLogEntry } from "@dashboard/shared";

type Figures = Pick<FoodLogEntry, "calories" | "protein_g" | "fat_g" | "carbs_g" | "fibre_g" | "sugar_g" | "sat_fat_g" | "salt_g">;

/** Why an entry's own figures won't be taken, at `times` what they are: 500 typed for 5.00, or grams as servings. */
export function tooMuch(e: Figures, times = 1): string | undefined {
  const past = (max: number, ...values: (number | null)[]) => values.some((v) => (v ?? 0) * times > max);
  return past(LIMITS.entryKcal.max, e.calories) ||
    past(LIMITS.entryGrams.max, e.protein_g, e.fat_g, e.carbs_g) ||
    past(LIMITS.labelGrams.max, e.fibre_g, e.sugar_g, e.sat_fat_g, e.salt_g)
    ? "Too much for one entry"
    : undefined;
}
