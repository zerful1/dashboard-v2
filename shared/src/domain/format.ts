import type { WorkoutSet, CardioEntry } from "../types";
import { bodyweightLabel } from "./bodyweight";

type ShownSet = Pick<WorkoutSet, "weight_kg" | "reps" | "is_bodyweight"> &
  Partial<Pick<WorkoutSet, "reps_left" | "reps_right">>;

/** Both sides when the set has them, never one to a line; summaries pass the counted reps alone. */
function repsText(s: ShownSet) {
  return s.reps_left != null && s.reps_right != null ? `L${s.reps_left}\u00a0R${s.reps_right}` : `${s.reps}`;
}

/** "80 × 8", "BW × 10", "BW+10 × 8", "30 × L10 R10": a set in a table whose column already says kg. */
export function setCell(s: ShownSet) {
  return s.is_bodyweight ? `${bodyweightLabel(s.weight_kg)} × ${repsText(s)}` : `${s.weight_kg} × ${repsText(s)}`;
}

/** What a cardio entry recorded, without its name: "5 mi, 40 min"; empty when only the name was given. A line never breaks
 *  between a figure and its unit. */
export function cardioFacts(entry: CardioEntry): string {
  const parts: string[] = [];
  if (entry.distance_miles != null) parts.push(`${entry.distance_miles}\u00a0mi`);
  if (entry.duration_minutes != null) parts.push(`${entry.duration_minutes}\u00a0min`);
  if (entry.speed != null) parts.push(`${entry.speed}\u00a0mph`);
  if (entry.incline != null) parts.push(`${entry.incline}%`);
  if (entry.calories_burned != null) parts.push(`${entry.calories_burned}\u00a0kcal`);
  return parts.join(", ");
}
