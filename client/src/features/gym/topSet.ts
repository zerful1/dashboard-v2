import { outranks, type WorkoutSet } from "@dashboard/shared";

/** The set that stands for a session: the heaviest. */
export function topSet(sets: WorkoutSet[]): WorkoutSet | null {
  if (sets.length === 0) return null;
  // Bodyweight sets never compare with weighted ones; among them, most added weight wins, then most reps.
  const weighted = sets.filter((s) => !s.is_bodyweight);
  return weighted.length
    ? weighted.reduce((best, s) => (s.weight_kg > best.weight_kg ? s : best), weighted[0]!)
    : sets.reduce((best, s) => (outranks(s, best) ? s : best), sets[0]!);
}
