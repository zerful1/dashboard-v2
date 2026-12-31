export interface TDEEInput {
  avgDailyIntake: number;  // kcal/day, averaged over the window
  weightChangeKg: number;  // latest - earliest weight in window (kg)
  days: number;            // window length in days
  daysWithFood: number;    // count of distinct days in the window with at least one food entry
}

/** The days of food, and of weigh-ins, an estimate takes. */
export const TDEE_MIN_DAYS = 14;

/** Adaptive TDEE: avgDailyIntake − weightChangeKg × 7700 / days. */
export function estimateTDEE(input: TDEEInput): number | null {
  if (input.days < TDEE_MIN_DAYS || input.daysWithFood < TDEE_MIN_DAYS) return null;
  const tdee = input.avgDailyIntake - (input.weightChangeKg * 7700) / input.days;
  return Math.round(tdee);
}
