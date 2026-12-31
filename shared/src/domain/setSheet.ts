import type { WorkoutSet } from "../types";

export interface SheetRow {
  n: number;
  /** Last time's set with this number, or null. */
  last: WorkoutSet | null;
  /** Today's set with this number, or null: deleted, or never logged. */
  today: WorkoutSet | null;
}

export interface SheetLayout {
  /** Every set number of today or last time, and `next`, in order. */
  rows: SheetRow[];
  /** The set being logged: the lowest number free today, so a set deleted to redo it goes back into its place. */
  next: number;
  /** Last time's set numbered `next`, or null. */
  nextLast: WorkoutSet | null;
}

/** Today against last time by set number. */
export function lastTimeRows(today: WorkoutSet[], last: WorkoutSet[]): SheetLayout {
  const t = new Map(today.map((s) => [s.set_number, s]));
  const l = new Map(last.map((s) => [s.set_number, s]));
  let next = 1;
  while (t.has(next)) next++;
  const numbers = [...new Set([...t.keys(), ...l.keys(), next])].sort((a, b) => a - b);
  return {
    rows: numbers.map((n) => ({ n, last: l.get(n) ?? null, today: t.get(n) ?? null })),
    next,
    nextLast: l.get(next) ?? null,
  };
}

type Weighed = Pick<WorkoutSet, "set_number" | "weight_kg" | "is_bodyweight">;

/** Last time's set `next`, when every set before it today had last time's weight: a lift that goes up set by set goes on
 *  as it did. Null once one differs, or with nothing before it. */
export function carriesOn(today: readonly Weighed[], last: readonly WorkoutSet[], next: number): WorkoutSet | null {
  const then = new Map(last.map((s) => [s.set_number, s]));
  const to = then.get(next);
  const before = today.filter((s) => s.set_number < next);
  if (!to || before.length === 0) return null;
  const same = before.every((s) => {
    const was = then.get(s.set_number);
    return was?.weight_kg === s.weight_kg && was.is_bodyweight === s.is_bodyweight && s.is_bodyweight === to.is_bodyweight;
  });
  return same ? to : null;
}

export interface SheetDefaults {
  /** The weight box's starting value: the weight of the set before it today (or what `carriesOn`), or "". */
  weight: string;
  /** The Added box's starting value on a bodyweight set, filled in rather than hinted: blank means plain bodyweight. */
  added: string;
  /** Grey hints from last time's matching set; null with no last time. */
  weightHint: string | null;
  repsHint: string | null;
  leftHint: string | null;
  rightHint: string | null;
  /** Whether the Bodyweight switch starts on. */
  bodyweight: boolean;
}

/** Starting values for set `next`; reps are only hinted, never filled, so Add set can't log an untyped set. */
export function sheetDefaults(today: WorkoutSet[], last: WorkoutSet[], next: number): SheetDefaults {
  const before = today.filter((s) => s.set_number < next);
  const previous =
    carriesOn(today, last, next) ??
    (before.length > 0 ? before : today).reduce<WorkoutSet | null>((p, s) => (!p || s.set_number > p.set_number ? s : p), null);
  const ordered = [...last].sort((a, b) => a.set_number - b.set_number);
  const match = ordered.find((s) => s.set_number === next) ?? ordered[ordered.length - 1] ?? null;
  // An ordinary weight is never offered as added weight, nor the other way round.
  const from = previous?.is_bodyweight ? previous : match?.is_bodyweight ? match : null;
  const reps = match ? String(match.reps) : null;
  return {
    weight: previous && !previous.is_bodyweight ? String(previous.weight_kg) : "",
    added: from && from.weight_kg > 0 ? String(from.weight_kg) : "",
    weightHint: match && !match.is_bodyweight ? String(match.weight_kg) : null,
    repsHint: reps,
    leftHint: match?.reps_left != null ? String(match.reps_left) : reps,
    rightHint: match?.reps_right != null ? String(match.reps_right) : reps,
    bodyweight: previous ? previous.is_bodyweight : (match?.is_bodyweight ?? false),
  };
}
