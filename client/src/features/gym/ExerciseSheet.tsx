import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type Ref, type RefObject } from "react";
import { lastTimeRows, setCell, sheetDefaults } from "@dashboard/shared";
import type { Exercise, LastTime, WorkoutSet } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SheetAction } from "@/components/ui/SheetAction";
import { useCoaching } from "@/hooks/useCoaching";
import { useExerciseNotes } from "@/hooks/useExerciseNotes";
import { useViewport } from "@/hooks/useViewport";
import { prettyDate } from "@/lib/dates";
import { parseDecimal } from "@/lib/number";
import { CoachingCard } from "./CoachingCard";
import { MachineNote } from "./MachineNote";
import { SetRidge, type RidgeRow } from "./SetRidge";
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
  /** The exercises before and after this one, one tap away. */
  previous?: Neighbour | null;
  next?: Neighbour | null;
  /** Always open in the page, as on a desktop, instead of a sheet. */
  panel?: boolean;
  /** The date being logged: another date starts the fields afresh, as another exercise does. */
  date?: string;
}

interface Neighbour {
  name: string;
  go: () => void;
}

/** To the exercise before or after. At an end it stays, faint, so the button beside it never moves under a thumb. */
function Step({ to, label, d }: { to: Neighbour | null; label: string; d: string }) {
  return (
    <button
      type="button"
      aria-disabled={!to || undefined}
      aria-label={to ? `${label} exercise: ${to.name}` : `No ${label.toLowerCase()} exercise`}
      onClick={() => to?.go()}
      className={cn("grid h-16 w-12 shrink-0 place-items-center border border-edge lg:h-14", to ? "hover:bg-raised" : "cursor-default text-dim")}
    >
      <svg width="9" height="16" viewBox="0 0 9 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d={d} />
      </svg>
    </button>
  );
}

const NO_SETS: WorkoutSet[] = [];

/** How wide a number runs in the narrow figures, in ems. */
const ems = (s: string) => Math.max(0.5, [...s].reduce((a, c) => a + (c === "." || c === "," ? 0.235 : 0.495), 0.03));

/** One huge number to write in, its unit under it. */
function Big({ unit, text, inputRef, placeholder, value, ...rest }: InputHTMLAttributes<HTMLInputElement> & { unit: string; text: string; inputRef?: Ref<HTMLInputElement> }) {
  return (
    <span className="flex min-w-0 flex-col">
      <Input
        ref={inputRef}
        type="number"
        {...rest}
        value={value}
        placeholder={placeholder}
        style={{ fontSize: "inherit", width: `calc(${ems(text)}em + 4px)` }}
        className={cn(
          "figure h-[0.84em] min-h-0 min-w-14 border-transparent p-0 font-[250] tracking-[-0.045em] placeholder:text-muted",
          // With no hint to show, a line says where to write.
          !placeholder && !value && "border-dim",
        )}
      />
      <span aria-hidden="true" className="lbl mt-2">
        {unit}
      </span>
    </span>
  );
}

/** A switch drawn as a knob on a short line. */
function Switch({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn("inline-flex min-h-11 items-center gap-2.5 font-semibold", on ? "text-text" : "text-muted")}
    >
      <svg aria-hidden="true" width="22" height="10">
        <path d="M0 5h22" strokeWidth="2" className={on ? "stroke-accent" : "stroke-dim"} />
        <circle cx="5" cy="5" r="5" fill="currentColor" className={cn("transition-transform duration-150", on && "translate-x-3")} />
      </svg>
      {children}
    </button>
  );
}

/** Logging one exercise: last time beside today, set by set, and the next set written huge under them. */
export function ExerciseSheet({
  exercise, todaySets, last, lastPending = false, todayPending = false, todayFailed = false, failedSet = null,
  onClose, onLogSet, onDeleteSet, previous = null, next = null, panel = false, date = "",
}: Props) {
  // By id and date, not the object: a refetch must not clear what is being typed.
  const open = exercise ? `${exercise.id} ${date}` : null;
  const view = useViewport();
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

  const notes = useExerciseNotes();
  const { data: coaching, isLoading } = useCoaching(exercise?.exercise_name ?? null);

  // On for a 'Unilateral' name or when last time was per side; the switch overrides, today's sets count.
  const sidedByDefault =
    !!exercise &&
    (/unilateral/i.test(exercise.exercise_name) ||
      lastSets.some((s) => s.reps_left !== null) ||
      todaySets.some((s) => s.reps_left !== null));

  // Reset on open, not close: clearing during the exit animation blanks the fields as the sheet slides away.
  useEffect(() => {
    if (open) {
      setReps("");
      setLeft("");
      setRight("");
      sidesTouched.current = false;
      bodyweightTouched.current = false;
      weightTouched.current = false;
      addedTouched.current = false;
    }
  }, [open]);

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
    if (open && !weightTouched.current) setWeight(defaults.weight);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the default is read when they load; a later one must not move the field
  }, [open, todayPending]);

  // Separate from the reset: last time can arrive after open, and the switches follow it until touched.
  useEffect(() => {
    if (open && !sidesTouched.current) setSides(sidedByDefault);
  }, [open, sidedByDefault]);

  useEffect(() => {
    if (open && !bodyweightTouched.current) setIsBodyweight(defaults.bodyweight);
  }, [open, defaults.bodyweight]);

  // Keeps the set being logged in view, on open and after each Add set. Optional call: jsdom lacks it.
  useEffect(() => {
    // Not in the page: there it would scroll the whole page on arrival.
    if (open && !panel) nextBlock.current?.scrollIntoView?.({ block: "nearest" });
  }, [open, rows.next, panel]);

  // Filled rather than hinted, as blank means plain bodyweight; it can come from last time, which arrives late.
  useEffect(() => {
    if (open && !addedTouched.current) setAdded(defaults.added);
  }, [open, defaults.added]);

  const whole = (v: string) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  // An empty field takes its hint: same as last time is common, and a mistaken set is one tap to delete.
  const r = whole(reps || (defaults.repsHint ?? ""));
  const l = whole(left || (defaults.leftHint ?? ""));
  const rt = whole(right || (defaults.rightHint ?? ""));
  const w = parseDecimal(isBodyweight ? added || "0" : weight || (defaults.weightHint ?? "")) ?? Number.NaN;
  const weightOk = Number.isFinite(w) && (isBodyweight ? w >= 0 : w > 0);
  const valid = weightOk && (sides ? l !== null && rt !== null : r !== null);
  // Enter in the reps field reaches submit without the button, so it checks too.
  const canLog = valid && !todayPending;

  const typeWeight = (v: string) => {
    // Typing a weight is a choice: a late last time must not flip the switch under it.
    bodyweightTouched.current = true;
    if (isBodyweight) {
      addedTouched.current = true;
      setAdded(v);
    } else {
      weightTouched.current = true;
      setWeight(v);
    }
  };
  // A text box, so a comma survives (a number input read "22,5" as 225); the arrows step it as before.
  const weightKeys = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return enterTo(sides ? leftInput : repsInput)(e);
    e.preventDefault();
    const from = parseDecimal(isBodyweight ? added : weight) ?? 0;
    typeWeight(String(Math.max(0, Math.round((from + (e.key === "ArrowUp" ? 0.5 : -0.5)) * 100) / 100)));
  };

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

  const table: RidgeRow[] = [
    ...rows.above,
    { n: rows.next, last: rows.nextLast, today: null },
    ...rows.below.map((s) => ({ n: s.set_number, last: s, today: null })),
  ];
  // Rows share what the screen has left after the name, the advice and the fields.
  // A narrow panel stacks, so its rows stay short.
  const height = panel && view.w < 1280 ? 52 : Math.max(48, Math.min(108, Math.floor((view.h - (panel ? 540 : 520)) / table.length)));
  const size = (text: string) => (text.length <= 7 ? "text-[min(40px,10vw)]" : text.length <= 9 ? "text-[min(32px,8vw)]" : "text-[min(25px,6.4vw)]");

  const weightText = (isBodyweight ? added : weight) || (isBodyweight ? "0" : (defaults.weightHint ?? "00"));
  const fields = sides
    ? [weightText, left || (defaults.leftHint ?? "0"), right || (defaults.rightHint ?? "0")]
    : [weightText, reps || (defaults.repsHint ?? "00")];
  const total = fields.reduce((a, f) => a + ems(f), 0);
  const cap = Math.round(Math.min(sides ? 128 : 168, view.h * 0.19));
  // The room the cross and the gaps take, in px.
  const gaps = sides ? 72 : 54;

  const nextSet = (
    <div ref={nextBlock} role="group" aria-labelledby={nextId} className="[container-type:inline-size]">
      <span id={nextId} className="sr-only">
        {todayPending ? "Next set" : `Set ${rows.next}`}
      </span>
      <p className="sr-only">
        {todayPending ? null : rows.nextLast ? (
          <>
            Last time <span>{setCell(rows.nextLast)}</span>
          </>
        ) : lastPending ? null : last ? (
          `No set ${rows.next} last time`
        ) : (
          "No last time"
        )}
      </p>
      <div className="flex items-start gap-2" style={{ fontSize: `min(${cap}px, calc((100cqw - ${gaps}px) / ${total}))` }}>
        <Big
          id="set-weight"
          aria-label={isBodyweight ? "Added (kg)" : "Weight (kg)"}
          unit={isBodyweight ? "kg added" : "kg"}
          text={weightText}
          type="text"
          inputMode="decimal"
          enterKeyHint="next"
          onKeyDown={weightKeys}
          placeholder={isBodyweight ? "0" : (defaults.weightHint ?? "")}
          value={isBodyweight ? added : weight}
          onChange={(e) => typeWeight(e.target.value)}
        />
        <span aria-hidden="true" className="figure mt-[0.2em] w-6 shrink-0 text-center text-[min(54px,0.4em)] font-[200] text-muted">
          ×
        </span>
        {sides ? (
          <>
            <Big inputRef={leftInput} id="set-left" aria-label="Left" unit="left" text={fields[1]!} inputMode="numeric" min="1"
              enterKeyHint="next" placeholder={defaults.leftHint ?? ""} value={left} onChange={(e) => setLeft(e.target.value)}
              onKeyDown={enterTo(rightInput)} />
            <span className="ml-2 flex">
              <Big inputRef={rightInput} id="set-right" aria-label="Right" unit="right" text={fields[2]!} inputMode="numeric" min="1"
                enterKeyHint="done" placeholder={defaults.rightHint ?? ""} value={right} onChange={(e) => setRight(e.target.value)}
                onKeyDown={enterSubmits} />
            </span>
          </>
        ) : (
          <Big inputRef={repsInput} id="set-reps" aria-label="Reps" unit="reps" text={fields[1]!} inputMode="numeric" min="1"
            enterKeyHint="done" placeholder={defaults.repsHint ?? ""} value={reps} onChange={(e) => setReps(e.target.value)}
            onKeyDown={enterSubmits} />
        )}
      </div>
    </div>
  );

  const body = (
    <div className="space-y-4">
      {/* Close under the name: it belongs to the machine, not to today. */}
      {exercise && (
        <div className="-mt-2 mb-1.5">
          <MachineNote key={exercise.exercise_name} exercise={exercise.exercise_name} {...notes} />
        </div>
      )}
      <CoachingCard data={coaching} isLoading={isLoading} />

      <div className={cn(panel && "flex flex-col xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] xl:gap-x-12")}>
        <div>
          {todayFailed && <p className="pb-2 text-muted">Couldn't load today's sets.</p>}
          {first && <p className="text-muted">First time on this one. Nothing to compare yet.</p>}
          {showHeader && (
            <table className="w-full table-fixed border-collapse">
              <colgroup>
                <col className="w-px" />
                {last && <col />}
                <col className="w-[68px]" />
                <col />
              </colgroup>
              <thead>
                <tr className="text-left text-[15px]">
                  <th scope="col" className="p-0">
                    <span className="sr-only">Set</span>
                  </th>
                  {last && (
                    <th scope="col" className="p-0 text-left font-normal whitespace-nowrap text-muted">
                      <span className="sr-only">Last </span>
                      {prettyDate(last.date)}
                    </th>
                  )}
                  <th aria-hidden="true" />
                  <th scope="col" className="p-0 text-left font-normal">
                    Today
                  </th>
                </tr>
              </thead>
              <tbody>
                {table.map((row, i) => {
                  const current = row.n === rows.next;
                  const was = row.last ? setCell(row.last) : "—";
                  const now = row.today ? setCell(row.today) : "—";
                  return (
                    <tr key={row.n} style={{ height }}>
                      <th scope="row" className="p-0">
                        <span className="sr-only">Set {row.n}</span>
                      </th>
                      {last && (
                        <td className={cn("figure p-0 leading-none font-[400] whitespace-nowrap", size(was), current ? "text-text" : "text-muted")}>
                          {was}
                        </td>
                      )}
                      {i === 0 && (
                        <td rowSpan={table.length} className="relative p-0">
                          <SetRidge rows={table} next={rows.next} row={height} />
                        </td>
                      )}
                      <td className="p-0">
                        {row.today ? (
                          // Only the cross deletes: a set is easy to brush with a thumb.
                          <div className="flex items-center">
                            <span className={cn("figure leading-none font-[400] whitespace-nowrap", size(now))}>{now}</span>
                            <button
                              type="button"
                              onClick={() => {
                                // As the weight does, a showing Added stays put when a set goes: it is often logged again.
                                if (isBodyweight) addedTouched.current = true;
                                onDeleteSet(row.today!.id);
                              }}
                              // A set still saving has an id the server never issued.
                              disabled={row.today.id.startsWith("optimistic-")}
                              aria-label={`Delete set ${row.n}`}
                              className="-mr-1 ml-auto grid size-11 shrink-0 place-items-center text-muted hover:text-negative disabled:opacity-30"
                            >
                              <svg width="12" height="12" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                                <path d="M1 1l8 8M9 1L1 9" />
                              </svg>
                            </button>
                          </div>
                        ) : (
                          <span className="figure text-[32px] text-muted">{now}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Stacked, what you write and press comes first: under the table it fell off a short screen. */}
        <div className={cn("pt-4", panel && "order-first pt-0 pb-6 xl:order-none xl:pt-6 xl:pb-0")}>
          {nextSet}
          <div className="mt-2 flex flex-wrap gap-x-7">
            <Switch
              on={isBodyweight}
              onClick={() => {
                bodyweightTouched.current = true;
                setIsBodyweight((v) => !v);
              }}
            >
              Bodyweight
            </Switch>
            <Switch
              on={sides}
              onClick={() => {
                sidesTouched.current = true;
                setSides((v) => !v);
              }}
            >
              Left / right
            </Switch>
          </div>
          <SheetAction>
            {/* No box of its own: in a sheet these stand in the bottom bar, in the page they need a row. */}
            <div className={panel ? "mt-4 flex gap-2.5" : "contents"}>
              {!panel && <Step to={previous} label="Previous" d="M8 1L1 8l7 7" />}
              {/* The one white action here. */}
              <Button onClick={submit} disabled={!canLog} className={cn("min-w-0 flex-1 px-2", !panel && "min-h-16")}>
                {`${isBodyweight ? "Add BW set" : "Add set"}${todayPending ? "" : ` ${rows.next}`}`}
              </Button>
              {panel && <Step to={previous} label="Previous" d="M8 1L1 8l7 7" />}
              <Step to={next} label="Next" d="M1 1l7 7-7 7" />
            </div>
          </SheetAction>
        </div>
      </div>
    </div>
  );

  if (panel) {
    if (!exercise) return null;
    return (
      <section aria-label={exercise.exercise_name}>
        <h2 className={cn("place mb-3 leading-none text-balance [overflow-wrap:anywhere]", exercise.exercise_name.length > 26 ? "text-[30px] xl:text-[36px]" : "text-[40px] xl:text-[56px]")}>
          {exercise.exercise_name}
        </h2>
        {body}
      </section>
    );
  }

  return (
    <Sheet open={!!exercise} onClose={onClose} title={exercise?.exercise_name ?? ""}>
      {body}
    </Sheet>
  );
}
