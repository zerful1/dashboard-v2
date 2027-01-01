import { outranks, type WorkoutSet } from "@dashboard/shared";

/** The set that stands for a session: the heaviest, and of those the one with the most reps. */
export function topSet(sets: WorkoutSet[]): WorkoutSet | null {
  // Bodyweight sets never compare with weighted ones: theirs is added weight.
  const weighted = sets.filter((s) => !s.is_bodyweight);
  const counted = weighted.length ? weighted : sets;
  return counted.reduce<WorkoutSet | null>((best, s) => (!best || outranks(s, best) ? s : best), null);
}
