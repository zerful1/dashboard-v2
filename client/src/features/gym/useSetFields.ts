import { useEffect, useRef, useState } from "react";
import { carriesOn, LIMITS, sheetDefaults, type Limit, type WorkoutSet } from "@dashboard/shared";
import { numberIn, parseDecimal, refusal } from "@/lib/number";

export type Reps = number | { left: number; right: number };

/** An Add set that came to nothing, as far as this device knows. */
export interface FailedSet {
  exercise_name: string;
  set_number: number;
  weight_kg: number;
  is_bodyweight: boolean;
  reps: Reps;
}

const isSaved = (sets: WorkoutSet[], f: FailedSet) =>
  sets.some(
    (s) =>
      s.exercise_name === f.exercise_name && s.set_number === f.set_number && s.weight_kg === f.weight_kg && s.is_bodyweight === f.is_bodyweight &&
      (typeof f.reps === "number" ? s.reps_left === null && s.reps === f.reps : s.reps_left === f.reps.left && s.reps_right === f.reps.right),
  );

/** One box to write a number in. */
export interface NumberBox {
  value: string;
  /** Last time's figure: shown while the box is empty, and logged if it stays so. */
  hint: string;
  change: (value: string) => void;
  /** Up or down a notch, for the arrow keys. */
  step: (by: 1 | -1) => void;
  /** Why what is typed can't be logged. */
  why?: string;
}

const EMPTY = { weight: "", added: "", reps: "", left: "", right: "" };
const UNTOUCHED = { weight: false, added: false, bodyweight: false, sides: false };

/** What is being typed for the next set of an exercise: where it starts, what late data may still change, and what would be logged. */
export function useSetFields({ open, name, todaySets, lastSets, next, todayPending, failedSet }: {
  /** Which exercise and date are open, or null. By id and date, not the object: a refetch must not clear what is being typed. */
  open: string | null;
  name: string;
  todaySets: WorkoutSet[];
  lastSets: WorkoutSet[];
  next: number;
  todayPending: boolean;
  failedSet: FailedSet | null;
}) {
  const defaults = sheetDefaults(todaySets, lastSets, next);
  // Added stands apart from the weight, so switching bodyweight on never carries an ordinary weight over.
  const [typed, setTyped] = useState(EMPTY);
  const [isBodyweight, setIsBodyweight] = useState(false);
  const [sides, setSides] = useState(false);
  // Once the user has typed in a box or flipped a switch, data arriving later does not overrule them.
  const touched = useRef(UNTOUCHED);
  const touch = (...what: (keyof typeof UNTOUCHED)[]) => {
    touched.current = { ...touched.current, ...Object.fromEntries(what.map((w) => [w, true])) };
  };
  const put = (patch: Partial<typeof EMPTY>) => setTyped((was) => ({ ...was, ...patch }));
  const putKg = (s: Pick<WorkoutSet, "weight_kg" | "is_bodyweight">) =>
    put(s.is_bodyweight ? { added: s.weight_kg > 0 ? String(s.weight_kg) : "" } : { weight: String(s.weight_kg) });
  // A weight typed for the set still to come: deleting another set leaves it alone.
  const ownKg = useRef(false);

  // On for a 'Unilateral' name or when last time was per side; the switch overrides, today's sets count.
  const sidedByDefault = /unilateral/i.test(name) || [...lastSets, ...todaySets].some((s) => s.reps_left !== null);

  // Reset on open, not close: clearing during the exit animation blanks the fields as the sheet slides away.
  useEffect(() => {
    if (!open) return;
    put({ reps: "", left: "", right: "" });
    touched.current = UNTOUCHED;
    ownKg.current = false;
  }, [open]);

  // Only its answer was lost: the list, read again, has it.
  const saved = failedSet !== null && isSaved(todaySets, failedSet);
  const gaveBack = useRef<FailedSet | null>(null);
  // A failed Add set gives back what it held, only to the sheet it was typed in; once per failure.
  useEffect(() => {
    if (!failedSet || failedSet.exercise_name !== name || gaveBack.current === failedSet || saved) return;
    gaveBack.current = failedSet;
    const { reps } = failedSet;
    // The weight too: it may have gone on to the next set's.
    putKg(failedSet);
    put(typeof reps === "number" ? { reps: String(reps) } : { left: String(reps.left), right: String(reps.right) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failedSet, saved]);

  // And takes it away again if it turns out to be saved, or a second press would log it as the next set.
  useEffect(() => {
    if (saved && gaveBack.current === failedSet) put({ reps: "", left: "", right: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as it turns up, and not as the same set is typed again
  }, [saved]);

  // Weight starts from today's previous set, which can arrive late: on open and once they load, unless typed.
  useEffect(() => {
    if (open && !touched.current.weight) put({ weight: defaults.weight });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the default is read when they load; a later one must not move the field
  }, [open, todayPending]);

  // Separate from the reset: last time can arrive after open, and the switches follow it until touched.
  useEffect(() => {
    if (open && !touched.current.sides) setSides(sidedByDefault);
  }, [open, sidedByDefault]);

  useEffect(() => {
    if (open && !touched.current.bodyweight) setIsBodyweight(defaults.bodyweight);
  }, [open, defaults.bodyweight]);

  // Filled rather than hinted, as blank means plain bodyweight; it can come from last time, which arrives late.
  useEffect(() => {
    if (open && !touched.current.added) put({ added: defaults.added });
  }, [open, defaults.added]);

  const box = (key: keyof typeof EMPTY, hint: string | null, limit: Limit, notch: number, unit = ""): NumberBox => {
    const value = typed[key];
    const change = (v: string) => {
      // Typing a weight is a choice: a late last time must not flip the switch under it.
      if (key === "weight" || key === "added") {
        touch(key, "bodyweight");
        ownKg.current = true;
      }
      put({ [key]: v });
    };
    return {
      value,
      hint: hint ?? "",
      change,
      step: (by) => change(String(Math.max(limit.min, Math.round(((parseDecimal(value) ?? 0) + by * notch) * 100) / 100))),
      why: refusal(value, limit, unit),
    };
  };
  const reps = box("reps", defaults.repsHint, LIMITS.reps, 1);
  const left = box("left", defaults.leftHint, LIMITS.reps, 1);
  const right = box("right", defaults.rightHint, LIMITS.reps, 1);
  const kg = isBodyweight ? box("added", "0", LIMITS.setKg, 0.5, "kg") : box("weight", defaults.weightHint, LIMITS.setKg, 0.5, "kg");

  // An empty box takes its hint: same as last time is common, and a mistaken set is one tap to delete.
  const inBox = (b: NumberBox, limit: Limit) => numberIn(b.value.trim() === "" ? b.hint : b.value, limit);
  const weight = inBox(kg, LIMITS.setKg);
  if (weight === 0 && !isBodyweight) kg.why = "For no weight, turn on Bodyweight";
  const [r, l, rt] = [inBox(reps, LIMITS.reps), inBox(left, LIMITS.reps), inBox(right, LIMITS.reps)];
  const counted: Reps | null = sides ? (l !== null && rt !== null ? { left: l, right: rt } : null) : r;

  return {
    kg,
    /** One box, or left and right. */
    reps: sides ? [left, right] : [reps],
    isBodyweight,
    sides,
    flipBodyweight: () => {
      touch("bodyweight");
      setIsBodyweight((on) => !on);
    },
    flipSides: () => {
      touch("sides");
      setSides((on) => !on);
    },
    /** What Add set would log, or null while something is missing or refused. */
    ready: weight !== null && (isBodyweight || weight > 0) && counted !== null ? { kg: weight, reps: counted, isBodyweight } : null,
    /** The reps go, so the hint shows. The weight stays for the next set, unless today is repeating last time: then it
     *  goes on to the weight that set had. An empty box stays empty, as its hint moves on by itself. */
    logged: () => {
      if (isBodyweight) touch("added");
      ownKg.current = false;
      put({ reps: "", left: "", right: "" });
      const now = [...todaySets, { set_number: next, weight_kg: weight ?? 0, is_bodyweight: isBodyweight }];
      let after = next + 1;
      while (todaySets.some((s) => s.set_number === after)) after++;
      const to = carriesOn(now, lastSets, after);
      if (to && (isBodyweight || kg.value.trim() !== "")) putKg(to);
    },
    /** Its number is the next one to log, most often to put it right, so its weight comes back. */
    deleted: (set: WorkoutSet) => {
      if (isBodyweight) touch("added");
      if (!ownKg.current) putKg(set);
    },
  };
}
