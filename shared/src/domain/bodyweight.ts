/** Bodyweight sets keep any ADDED weight in weight_kg (0 is plain bodyweight): more added wins, then more reps. */
export function outranks(
  a: { weight_kg: number; reps: number },
  b: { weight_kg: number; reps: number },
): boolean {
  return a.weight_kg > b.weight_kg || (a.weight_kg === b.weight_kg && a.reps > b.reps)
}

/** "BW", or "BW+10" with weight added. */
export function bodyweightLabel(addedKg: number): string {
  return addedKg > 0 ? `BW+${addedKg}` : 'BW'
}
