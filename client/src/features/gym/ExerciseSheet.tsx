import { useEffect, useId, useRef, useState } from "react";
import { MAX_SETS, lastTimeRows, setCell, toLocalISO } from "@dashboard/shared";
import type { Exercise, LastTime, WorkoutSet } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { SheetAction } from "@/components/ui/SheetAction";
import { useAwake } from "@/hooks/useAwake";
import { useCoaching } from "@/hooks/useCoaching";
import { useExerciseNotes } from "@/hooks/useExerciseNotes";
import { useOneTap } from "@/hooks/useOneTap";
import { useViewport } from "@/hooks/useViewport";
import { useRoomy } from "@/hooks/useWide";
import { cn } from "@/lib/cn";
import { announce } from "@/lib/announce";
import { useMotionSafe } from "@/lib/motion";
import { CoachingCard } from "./CoachingCard";
import { MachineNote } from "./MachineNote";
import { NextSet } from "./NextSet";
import { SetTable } from "./SetTable";
import { useSetFields, type FailedSet, type Reps } from "./useSetFields";

interface Props {
  exercise: Exercise | null;
  todaySets: WorkoutSet[];
  /** The last time this exercise was done, on any day. */
  last: LastTime | null;
  /** Last time isn't in, still loading or failed: claim nothing about it. */
  lastUnknown?: boolean;
  /** Today's sets are still loading: the server upserts on the next set's number, so log nothing yet. */
  todayPending?: boolean;
  /** Today's sets failed to load: still unknown, and the sheet says why it waits. */
  todayFailed?: boolean;
  /** An Add set that failed to save: its reps go back in, if it was this exercise's. */
  failedSet?: FailedSet | null;
  onClose: () => void;
  /** Answers once the set is saved. */
  onLogSet: (weightKg: number, reps: Reps, isBodyweight: boolean, setNumber: number) => Promise<unknown>;
  onDeleteSet: (id: string) => void;
  /** The exercises before and after this one, one tap away. */
  previous?: Neighbour | null;
  next?: Neighbour | null;
  /** Always open in the page, as on a desktop, instead of a sheet. */
  panel?: boolean;
  /** The date being logged: another date starts the fields afresh, as another exercise does. */
  date?: string;
  /** The page's today. */
  today?: string;
  /** That date in words. */
  day?: string;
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
      onClick={() => {
        if (!to) return;
        to.go();
        // The focus stays on this button, which by then names the one after.
        announce(to.name);
      }}
      className={cn("grid h-16 w-[48px] shrink-0 place-items-center border border-edge lg:h-14", to ? "hover:bg-raised" : "cursor-default text-dim")}
    >
      <svg width="9" height="16" viewBox="0 0 9 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d={d} />
      </svg>
    </button>
  );
}

/** A switch drawn as a knob on a short line. */
function Switch({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn("inline-flex min-h-11 items-center gap-2.5 font-semibold hover:text-text", on ? "text-text" : "text-muted")}
    >
      <svg aria-hidden="true" width="22" height="10">
        <path d="M0 5h22" strokeWidth="2" className={on ? "stroke-accent" : "stroke-dim"} />
        <circle cx="5" cy="5" r="5" fill="currentColor" className={cn("transition-transform duration-150", on && "translate-x-3")} />
      </svg>
      {children}
    </button>
  );
}

const NO_SETS: WorkoutSet[] = [];

/** Logging one exercise: last time beside today, set by set, and the next set written huge under them. */
export function ExerciseSheet({
  exercise, todaySets, last, lastUnknown = false, todayPending = false, todayFailed = false, failedSet = null,
  onClose, onLogSet, onDeleteSet, previous = null, next = null, panel = false, date = "", today = toLocalISO(), day = "Today",
}: Props) {
  const open = exercise ? `${exercise.id} ${date}` : null;
  const view = useViewport();
  const roomy = useRoomy();
  const safe = useMotionSafe();
  const lastSets = last?.sets ?? NO_SETS;
  const table = lastTimeRows(todaySets, lastSets);
  const n = table.next;
  const fields = useSetFields({ open, name: exercise?.exercise_name ?? "", todaySets, lastSets, next: n, todayPending, failedSet });
  const nextBlock = useRef<HTMLDivElement>(null);
  const nextId = useId();
  const oneTap = useOneTap();
  // Of its own: a set deleted and logged again at once is two things meant.
  const oneDelete = useOneTap();
  // Said once and out loud: on the screen, the set landing in its row says it.
  const [said, setSaid] = useState("");
  const notes = useExerciseNotes();
  const { data: coaching, isLoading } = useCoaching(exercise?.exercise_name ?? null, date);
  // A phone by the bench stays on between sets; a desktop's panel is always open.
  useAwake(!!exercise && !panel);

  // Keeps the set being logged in view, on open and after each Add set. Optional call: jsdom lacks it.
  useEffect(() => {
    // Not in the page: there it would scroll the whole page on arrival.
    if (open && !panel) nextBlock.current?.scrollIntoView?.({ block: "nearest" });
  }, [open, n, panel]);

  // On a laptop the fourth set landed under the window's edge. Once, to the top, so Add set moves no more after that.
  const whole = useRef<HTMLElement>(null);
  const logged = useRef(0);
  useEffect(() => {
    const [n, row] = [logged.current, whole.current?.querySelector(`tbody tr:nth-child(${logged.current})`)];
    logged.current = 0;
    if (n && row && row.getBoundingClientRect().bottom > window.innerHeight) whole.current?.scrollIntoView({ block: "start", behavior: safe ? "smooth" : "auto" });
  }, [n, safe]);

  const full = n > MAX_SETS;
  const { ready } = fields;
  // Enter in the last box reaches submit without the button, so it checks too.
  const canLog = !!ready && !todayPending && !full;
  const submit = () => {
    if (!canLog || !exercise || !oneTap()) return;
    const { reps } = ready;
    const sides = typeof reps === "number" ? { reps } : { reps: 0, reps_left: reps.left, reps_right: reps.right };
    const words = `Set ${n} logged, ${setCell({ weight_kg: ready.kg, is_bodyweight: ready.isBodyweight, ...sides })}`;
    onLogSet(ready.kg, ready.reps, ready.isBodyweight, n).then(
      () => setSaid(words),
      // The toast says that one.
      () => {},
    );
    logged.current = n;
    fields.logged();
  };
  const remove = (id: string) => {
    // The rows grow as one goes, so the next cross comes under the second half of a double tap.
    if (!oneDelete()) return;
    const gone = todaySets.find((s) => s.id === id);
    if (gone) fields.deleted(gone);
    onDeleteSet(id);
    // Its button goes with it. The set to log now is the one that was deleted.
    nextBlock.current?.focus({ preventScroll: true });
  };

  // Until last time (and today's sets) load the sheet claims nothing: 'not loaded yet' is not 'never done'.
  const first = !lastUnknown && !todayPending && !last && todaySets.length === 0;
  // A narrow panel has the next set over the table, so both stay low.
  const stacked = panel && !roomy;
  // Rows share what the screen has left after the name, the advice and the fields.
  const height = stacked ? 52 : Math.max(48, Math.min(108, Math.floor((view.h - (panel ? 540 : 520)) / table.rows.length)));

  const body = (
    // Side by side, the next set starts at the top, or a laptop's window ends above Add set.
    <div className={cn("flex flex-col gap-4", panel && "xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] xl:grid-rows-[auto_1fr] xl:gap-x-12")}>
      <div className={cn("space-y-4", panel && "order-first")}>
        {/* Close under the name: it belongs to the machine, not to today. */}
        {exercise && (
          <div className="-mt-2 mb-1.5">
            <MachineNote key={exercise.exercise_name} exercise={exercise.exercise_name} {...notes} />
          </div>
        )}
        <CoachingCard data={coaching} isLoading={isLoading} />
      </div>

      <div className={cn(panel && "xl:col-start-1")}>
        {todayFailed && <p className="pb-2 text-muted">Couldn't load your sets</p>}
        {first && <p className="text-muted">First time on this one. Nothing to compare yet.</p>}
        {(last || todaySets.length > 0) && <SetTable rows={table.rows} day={day} today={today} next={n} last={last} height={height} onDelete={remove} />}
      </div>

      {/* Stacked, what you write and press comes first: under the table it fell off a short screen. */}
      <div className={cn(panel && "-order-1 pb-2 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:pb-0")}>
        <div ref={nextBlock} role="group" tabIndex={-1} aria-labelledby={nextId} className="outline-hidden [container-type:inline-size]">
          <span id={nextId} className="sr-only">
            {todayPending ? "Next set" : `Set ${n}`}
          </span>
          <p className="sr-only">
            {todayPending ? null : table.nextLast ? (
              <>
                Last time <span>{setCell(table.nextLast)}</span>
              </>
            ) : lastUnknown ? null : last ? (
              `No set ${n} last time`
            ) : (
              "No last time"
            )}
          </p>
          <NextSet fields={fields} most={view.h * (stacked ? 0.14 : 0.19)} onSubmit={submit} />
        </div>
        <p role="status" className="sr-only">
          {said}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-7">
          <Switch on={fields.isBodyweight} onClick={fields.flipBodyweight}>
            Bodyweight
          </Switch>
          <Switch on={fields.sides} onClick={fields.flipSides}>
            Left / right
          </Switch>
        </div>
        {full && <p className="mt-2 text-muted">{MAX_SETS} sets is the most for one exercise.</p>}
        <SheetAction>
          {/* No box of its own: in a sheet these stand in the bottom bar, in the page they need a row. */}
          <div className={panel ? "mt-4 flex gap-2.5" : "contents"}>
            {!panel && <Step to={previous} label="Previous" d="M8 1L1 8l7 7" />}
            {/* The one white action here. */}
            <Button onClick={submit} disabled={!canLog} className={cn("min-w-0 flex-1 px-2 large-text:order-first large-text:basis-full max-[359px]:px-1 max-[359px]:text-[0.9375rem]", !panel && "min-h-16")}>
              {`${fields.isBodyweight ? "Add BW set" : "Add set"}${todayPending || full ? "" : ` ${n}`}`}
            </Button>
            {panel && <Step to={previous} label="Previous" d="M8 1L1 8l7 7" />}
            <Step to={next} label="Next" d="M1 1l7 7-7 7" />
          </div>
        </SheetAction>
      </div>
    </div>
  );

  if (panel) {
    if (!exercise) return null;
    return (
      <section ref={whole} aria-label={exercise.exercise_name} className="scroll-mt-6">
        <h2 className={cn("place mb-3 leading-none text-balance [overflow-wrap:anywhere]", exercise.exercise_name.length > 26 ? "text-[30px] xl:text-[36px]" : "text-[40px] xl:text-[56px] short:text-[30px] xl:short:text-[40px]")}>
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
