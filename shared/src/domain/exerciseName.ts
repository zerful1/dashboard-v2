export interface ExerciseNameRow {
  exercise_name: string;
  /** 0 for a name only logged sets hold. */
  day_type: number;
}

export interface RenameEvaluation {
  /** A day listing the exercise already has the new name — blocks save. */
  sameDayCollision: boolean;
  /** That day's number. */
  collisionDay: number | null;
  /** Another exercise has this name, so renaming merges history; holds its exact casing. */
  mergeWith: string | null;
}

export function evaluateRename(
  rows: ExerciseNameRow[],
  oldName: string,
  dayType: number,
  newName: string,
  /** The split's days: a clash on a removed day can't be fixed by hand, so the rename drops that row instead. */
  splitDays?: number[],
): RenameEvaluation {
  const target = newName.trim().toLowerCase();
  // Rows holding oldName are the exercise being renamed (the cascade hits every day).
  const others = rows.filter(
    r => r.exercise_name !== oldName && r.exercise_name.toLowerCase() === target,
  );

  // The rename reaches every day holding oldName, so each of them is checked, the current one first.
  const days = [dayType, ...rows.filter(r => r.exercise_name === oldName).map(r => r.day_type)];
  const clash = days.find(
    d => (d === dayType || !splitDays || splitDays.includes(d)) && others.some(r => r.day_type === d),
  );
  if (clash !== undefined) {
    return { sameDayCollision: true, collisionDay: clash, mergeWith: null };
  }

  const exact = others.find(r => r.exercise_name === newName.trim());
  return { sameDayCollision: false, collisionDay: null, mergeWith: (exact ?? others[0])?.exercise_name ?? null };
}
