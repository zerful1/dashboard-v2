import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Trash2 } from "lucide-react";
import { lastTimeRows, setCell, sheetDefaults } from "@dashboard/shared";
import type { Exercise, LastTime, WorkoutSet } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { useCoaching } from "@/hooks/useCoaching";
import { prettyDate } from "@/lib/dates";
import { CoachingCard } from "./CoachingCard";
import { cn } from "@/lib/cn";

interface Props {
  exercise: Exercise | null;
  todaySets: WorkoutSet[];
  /** The last time this exercise was done, on any day. */
  last: LastTime | null;
  /** Last time is still loading: claim nothing about it until it has. */
  lastPending?: boolean;
  /** Today's sets are still loading: the server upserts on the next set's number, so log nothing yet. */
  todayPending?: boolean;
  /** Today's sets failed to load: still unknown, and the sheet says why it waits. */
  todayFailed?: boolean;
  /** An Add set that failed to save: its reps go back in, if it was this exercise's. */
  failedSet?: { exercise_name: string; reps: number | { left: number; right: number } } | null;
  onClose: () => void;
  onLogSet: (
    weightKg: number,
    reps: number | { left: number; right: number },
    isBodyweight: boolean,
    setNumber: number,
  ) => void;
  onDeleteSet: (id: string) => void;
}

const NO_SETS: WorkoutSet[] = [];

/** Logging one exercise: today against last time, with the set being logged as a block between. */
export function ExerciseSheet({
  exercise, todaySets, last, lastPending = false, todayPending = false, todayFailed = false, failedSet = null,
  onClose, onLogSet, onDeleteSet,
}: Props) {
  const lastSets = last?.sets ?? NO_SETS;
  const rows = lastTimeRows(todaySets, lastSets);
  const defaults = sheetDefaults(todaySets, lastSets, rows.next);

  const [weight, setWeight] = useState("");
  // Apart from the weight, so switching bodyweight on never carries an ordinary weight over as added.
  const [added, setAdded] = useState("");
  const [reps, setReps] = useState("");
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const [isBodyweight, setIsBodyweight] = useState(false);
  const [sides, setSides] = useState(false);
  // Once the user flips a switch, data arriving later does not overrule them.
  const sidesTouched = useRef(false);
  const bodyweightTouched = useRef(false);
  const weightTouched = useRef(false);
  const addedTouched = useRef(false);
  const nextBlock = useRef<HTMLDivElement>(null);
  const repsInput = useRef<HTMLInputElement>(null);
  const leftInput = useRef<HTMLInputElement>(null);
  const rightInput = useRef<HTMLInputElement>(null);
  const nextId = useId();

  const { data: coaching, isLoading } = useCoaching(exercise?.exercise_name ?? null);

  // On for a 'Unilateral' name or when last time was per side; the switch overrides, today's sets count.
  const sidedByDefault =
    !!exercise &&
    (/unilateral/i.test(exercise.exercise_name) ||
      lastSets.some((s) => s.reps_left !== null) ||
      todaySets.some((s) => s.reps_left !== null));

  // Reset on open, not close: clearing during the exit animation blanks the fields as the sheet slides away.
  useEffect(() => {
    if (exercise) {
      setReps("");
      setLeft("");
      setRight("");
      sidesTouched.current = false;
      bodyweightTouched.current = false;
      weightTouched.current = false;
      addedTouched.current = false;
    }
  }, [exercise]);

  // A failed Add set gives back its reps, only to the sheet they were typed in; once per failure.
  useEffect(() => {
    if (!failedSet || failedSet.exercise_name !== exercise?.exercise_name) return;
    if (typeof failedSet.reps === "number") {
      setReps(String(failedSet.reps));
    } else {
      setLeft(String(failedSet.reps.left));
      setRight(String(failedSet.reps.right));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failedSet]);

  // Weight starts from today's previous set, which can arrive late: on open and once they load, unless typed.
  useEffect(() => {
    if (exercise && !weightTouched.current) setWeight(defaults.weight);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the default is read when they load; a later one must not move the field
  }, [exercise, todayPending]);

  // Separate from the reset: last time can arrive after open, and the switches follow it until touched.
  useEffect(() => {
    if (exercise && !sidesTouched.current) setSides(sidedByDefault);
  }, [exercise, sidedByDefault]);

  useEffect(() => {
    if (exercise && !bodyweightTouched.current) setIsBodyweight(defaults.bodyweight);
  }, [exercise, defaults.bodyweight]);

  // Keeps the set being logged in view, on open and after each Add set. Optional call: jsdom lacks it.
  useEffect(() => {
    if (exercise) nextBlock.current?.scrollIntoView?.({ block: "nearest" });
  }, [exercise, rows.next]);

  // Filled rather than hinted, as blank means plain bodyweight; it can come from last time, which arrives late.
  useEffect(() => {
    if (exercise && !addedTouched.current) setAdded(defaults.added);
  }, [exercise, defaults.added]);

  const whole = (v: string) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  // An empty field takes its hint: same as last time is common, and a mistaken set is one tap to delete.
  const r = whole(reps || (defaults.repsHint ?? ""));
  const l = whole(left || (defaults.leftHint ?? ""));
  const rt = whole(right || (defaults.rightHint ?? ""));
  const w = Number.parseFloat(isBodyweight ? added || "0" : weight || (defaults.weightHint ?? ""));
  const weightOk = Number.isFinite(w) && (isBodyweight ? w >= 0 : w > 0);
  const valid = weightOk && (sides ? l !== null && rt !== null : r !== null);
  // Enter in the reps field reaches submit without the button, so it checks too.
  const canLog = valid && !todayPending;

  const submit = () => {
    if (!canLog || !exercise) return;
    onLogSet(w, sides ? { left: l!, right: rt! } : r!, isBodyweight, rows.next);
    // Logged with it, so deleting that set must not move the field.
    if (isBodyweight) addedTouched.current = true;
    // The weight stays for the next set; the reps clear so the hint shows.
    setReps("");
    setLeft("");
    setRight("");
  };

  // Enter moves across and the last field's Enter logs: Android's action key sends it, an iPhone's has none.
  const enterTo = (next: RefObject<HTMLInputElement | null>) => (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    next.current?.focus();
  };
  const enterSubmits = (e: KeyboardEvent) => {
    if (e.key === "Enter") submit();
  };

  // Until last time (and today's sets) load the sheet claims nothing: 'not loaded yet' is not 'never done'.
  const first = !lastPending && !todayPending && !last && todaySets.length === 0;
  const showHeader = !!last || rows.above.length > 0;

  // One column plan for both tables, so the rows below the block line up with the rows above it.
  const columns = (
    <colgroup>
      <col className="w-[18%]" />
      {last && <col />}
      <col />
      <col className="w-10" />
    </colgroup>
  );

  const nextSet = (
    // A tint, not a box: the set being logged is the selected item.
    <div ref={nextBlock} role="group" aria-labelledby={nextId} className="rounded-xl bg-accent/5 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span id={nextId} className="text-sm font-semibold">
          {todayPending ? "Next set" : `Set ${rows.next}`}
        </span>
        <span className="tnum text-xs text-muted">
          {todayPending ? null : rows.nextLast ? (
            <>
              Last time <span className="font-semibold text-text">{setCell(rows.nextLast)}</span>
            </>
          ) : lastPending ? null : last ? (
            `No set ${rows.next} last time`
          ) : (
            "No last time"
          )}
        </span>
      </div>
      <div className="mt-2 flex gap-2">
        <div className="flex-1">
          <Field label={isBodyweight ? "Added (kg)" : "Weight (kg)"} htmlFor="set-weight">
            <Input
              id="set-weight"
              type="number"
              inputMode="decimal"
              step="0.5"
              min="0"
              enterKeyHint="next"
              onKeyDown={enterTo(sides ? leftInput : repsInput)}
              placeholder={isBodyweight ? "0" : (defaults.weightHint ?? "kg")}
              value={isBodyweight ? added : weight}
              onChange={(e) => {
                // Typing a weight is a choice: a late last time must not flip the switch under it.
                bodyweightTouched.current = true;
                if (isBodyweight) {
                  addedTouched.current = true;
                  setAdded(e.target.value);
                } else {
                  weightTouched.current = true;
                  setWeight(e.target.value);
                }
              }}
            />
          </Field>
        </div>
        {sides ? (
          <>
            <div className="flex-1">
              <Field label="Left" htmlFor="set-left">
                <Input ref={leftInput} id="set-left" type="number" inputMode="numeric" min="1" enterKeyHint="next"
                  placeholder={defaults.leftHint ?? "L"} value={left} onChange={(e) => setLeft(e.target.value)}
                  onKeyDown={enterTo(rightInput)} />
              </Field>
            </div>
            <div className="flex-1">
              <Field label="Right" htmlFor="set-right">
                <Input ref={rightInput} id="set-right" type="number" inputMode="numeric" min="1" enterKeyHint="done"
                  placeholder={defaults.rightHint ?? "R"} value={right} onChange={(e) => setRight(e.target.value)}
                  onKeyDown={enterSubmits} />
              </Field>
            </div>
          </>
        ) : (
          <div className="flex-1">
            <Field label="Reps" htmlFor="set-reps">
              <Input ref={repsInput} id="set-reps" type="number" inputMode="numeric" min="1" enterKeyHint="done"
                placeholder={defaults.repsHint ?? "reps"} value={reps} onChange={(e) => setReps(e.target.value)}
                onKeyDown={enterSubmits} />
            </Field>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <Sheet open={!!exercise} onClose={onClose} title={exercise?.exercise_name ?? ""}>
      {/* The body scrolls on a long session; the next-set block is kept in view. */}
      <div className="max-h-[70vh] space-y-4 overflow-y-auto overscroll-contain">
        <CoachingCard data={coaching} isLoading={isLoading} />

        {/* The block keeps one place in the tree, so last time arriving never rebuilds the inputs. */}
        <div className="space-y-2">
          {todayFailed && <p className="text-xs text-muted">Couldn't load today's sets.</p>}
          {first && <p className="text-xs text-muted">First time on this one. Nothing to compare yet.</p>}
          {showHeader && (
            <table className="w-full table-fixed border-collapse text-[13px]">
              {columns}
              <thead>
                <tr>
                  <th scope="col" className="pb-1.5 text-left">
                    <span className="sr-only">Set</span>
                  </th>
                  {last && (
                    <th scope="col" className="pb-1.5 text-left font-normal">
                      <span className="lbl">Last · {prettyDate(last.date)}</span>
                    </th>
                  )}
                  <th scope="col" className="pb-1.5 text-left font-normal">
                    <span className="lbl">Today</span>
                  </th>
                  <th scope="col">
                    <span className="sr-only">Delete</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.above.map((row) => (
                  <tr key={row.n} className="border-t border-raised">
                    <th scope="row" className="py-2 text-left font-normal text-muted">
                      Set {row.n}
                    </th>
                    {last && <td className="tnum py-2 text-muted">{row.last ? setCell(row.last) : "—"}</td>}
                    <td className={cn("tnum py-2", row.today ? "text-text" : "text-muted")}>
                      {row.today ? setCell(row.today) : "—"}
                    </td>
                    <td>
                    {row.today && (
                      <button
                        onClick={() => {
                          // As the weight does, a showing Added stays put when a set goes: it is often logged again.
                          if (isBodyweight) addedTouched.current = true;
                          onDeleteSet(row.today!.id);
                        }}
                        // A set still saving has an id the server never issued.
                        disabled={row.today.id.startsWith("optimistic-")}
                        aria-label={`Delete set ${row.n}`}
                        // 40px to tap, with the icon kept at the row's end.
                        className="flex h-10 w-10 items-center justify-end pr-1 text-negative disabled:opacity-40"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {nextSet}
          {rows.below.length > 0 && (
            <table className="w-full table-fixed border-collapse text-[13px]">
              {columns}
              <tbody>
                {rows.below.map((s) => (
                  <tr key={s.set_number} className="border-t border-raised">
                    <th scope="row" className="py-2 text-left font-normal text-muted">
                      Set {s.set_number}
                    </th>
                    <td className="tnum py-2 text-muted">{setCell(s)}</td>
                    <td className="py-2 text-muted">—</td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => {
              bodyweightTouched.current = true;
              setIsBodyweight((v) => !v);
            }}
            aria-pressed={isBodyweight}
            className={cn(
              "flex-1 rounded-full py-2 text-xs font-medium",
              isBodyweight ? "border border-transparent bg-accent/10 text-accent" : "border border-edge text-muted",
            )}
          >
            {isBodyweight ? "Bodyweight: on" : "Mark as bodyweight"}
          </button>
          <button
            onClick={() => {
              sidesTouched.current = true;
              setSides((v) => !v);
            }}
            aria-pressed={sides}
            className={cn(
              "flex-1 rounded-full py-2 text-xs font-medium",
              sides ? "border border-transparent bg-accent/10 text-accent" : "border border-edge text-muted",
            )}
          >
            {sides ? "Left / right: on" : "Left / right"}
          </button>
        </div>

        {/* The one white action in this sheet. */}
        <Button onClick={submit} disabled={!canLog} className="w-full">
          {`${isBodyweight ? "Add BW set" : "Add set"}${todayPending ? "" : ` ${rows.next}`}`}
        </Button>
      </div>
    </Sheet>
  );
}
