import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { guessMuscles, MUSCLES, MUSCLE_NAMES, musclesOf, worksText, type Muscle, type Worked } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { SheetAction, SheetBar } from "@/components/ui/SheetAction";
import { useExerciseMuscles, useSavingMuscles } from "@/hooks/useExerciseMuscles";
import { useMapBody } from "@/hooks/useMapBody";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useSize } from "@/hooks/useSize";
import { useViewport } from "@/hooks/useViewport";
import { cn } from "@/lib/cn";
import { useMotionSafe } from "@/lib/motion";
import { standing } from "./body";
import { FULL } from "./drawMuscles";
import { MuscleBodies } from "./MuscleBodies";
import { useUnder } from "./useUnder";

const NOTHING: Worked = { main: [], also: [] };
/** Room above it for the sheet's own title, when closing the editor brings it back into view. */
const LINE = "scroll-mt-28 flex min-h-11 max-w-full items-center py-1.5 text-left underline decoration-dim decoration-1 underline-offset-[6px] hover:text-text";

/** What a lift works, under its name: the app's guess, or the user's own answer. Pressed to put it right. */
export function WorksLine({ exercise }: { exercise: string }) {
  const { own, isLoading, save } = useExerciseMuscles();
  const saving = useSavingMuscles(exercise);
  const retry = useRetryFailed();
  const [editing, setEditing] = useState(false);
  const line = useRef<HTMLButtonElement>(null);
  const edited = useRef(false);

  // Closing the editor takes away what had focus, so it goes back to the line that opened it.
  useEffect(() => {
    if (!editing && edited.current) {
      line.current?.focus({ preventScroll: true });
      line.current?.scrollIntoView?.({ block: "nearest" });
    }
    edited.current = editing;
  }, [editing]);
  // Nor is it left on nothing when a second try answers: the word pressed for it gives way to the line.
  const retried = useRef(false);
  useEffect(() => {
    if (retried.current && !isLoading && document.activeElement === document.body) line.current?.focus({ preventScroll: true });
    if (!isLoading) retried.current = false;
  }, [isLoading]);

  // Not known is not "the app's guess": showing that over an answer that didn't load would say it was lost.
  if (!own) {
    return isLoading ? (
      <div className="min-h-11" />
    ) : (
      <button
        ref={line}
        type="button"
        onClick={() => {
          retried.current = true;
          retry();
        }}
        className={cn(LINE, "text-muted")}
      >
        Couldn&apos;t load what this works. Retry
      </button>
    );
  }

  // Closed and opened again before it saved: a new answer would start from the old one, and undo the one on its way.
  if (saving && !editing) return <p className="flex min-h-11 items-center text-muted">Saving…</p>;

  const works = musclesOf(exercise, own);
  if (!editing) {
    return (
      <button
        ref={line}
        type="button"
        onClick={() => setEditing(true)}
        className={cn(LINE, works ? "text-muted" : "font-semibold")}
      >
        {works ? worksText(works) || "Not on the muscle map" : "Say what this works"}
      </button>
    );
  }
  return (
    <WorksEditor
      start={works ?? NOTHING}
      guess={guessMuscles(exercise)}
      mine={own.some((o) => o.exercise_name === exercise)}
      saving={saving}
      onSave={(answer) => save.mutate({ exercise_name: exercise, works: answer }, { onSuccess: () => setEditing(false) })}
      onCancel={() => setEditing(false)}
    />
  );
}

const known = (m: Muscle) => MUSCLES.includes(m);

const same = (a: Worked, b: Worked) =>
  MUSCLES.every((m) => a.main.includes(m) === b.main.includes(m) && a.also.includes(m) === b.also.includes(m));

/** Tapped round: nothing, works, helps, nothing. */
function turned({ main, also }: Worked, m: Muscle): Worked {
  if (main.includes(m)) return { main: main.filter((x) => x !== m), also: [...also, m] };
  if (also.includes(m)) return { main, also: also.filter((x) => x !== m) };
  return { main: [...main, m], also };
}

function WorksEditor({ start, guess, mine, saving, onSave, onCancel }: {
  start: Worked;
  guess: Worked | null;
  /** Whether the user has already given their own answer. */
  mine: boolean;
  saving: boolean;
  /** Null goes back to the app's guess. */
  onSave: (answer: Worked | null) => void;
  onCancel: () => void;
}) {
  // A restored file could name a muscle this version doesn't have, and the server would refuse the answer for it.
  const [draft, setDraft] = useState<Worked>(() => ({ main: start.main.filter(known), also: start.also.filter(known) }));
  const sex = useMapBody();
  const safe = useMotionSafe();
  const top = useRef<HTMLElement>(null);
  const words = useRef<HTMLDivElement>(null);
  // The line pressed to get here is gone, and a screen reader would be left at the top of the page.
  useEffect(() => words.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  // Much taller than that line, it can reach past the end of what is in sight.
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "nearest", behavior: safe ? "smooth" : "auto" });
  }, [safe]);
  // Save can't be pressed while it saves, so it loses the focus. Still here after that, it didn't save, and gets it back.
  const action = useRef<HTMLButtonElement>(null);
  const saved = useRef(false);
  useEffect(() => {
    if (saved.current && !saving && document.activeElement === document.body) action.current?.focus({ preventScroll: true });
    saved.current = saving;
  }, [saving]);
  const [host, { w }] = useSize<HTMLDivElement>({ w: 353, h: 0 });
  const view = useViewport();
  // On a short window the lift's name must still fit above it, and every word below.
  const h = Math.floor(Math.min(w * 0.8, Math.max(200, Math.min(300, view.h * 0.29))));
  const turn = (m: Muscle) => setDraft((d) => turned(d, m));
  const { under, over } = useUnder();
  const nothing = draft.main.length + draft.also.length === 0;
  // Not in one, it is in Stats' panel on a desktop: wide, but on a laptop too short for the words to go under the drawing.
  const inSheet = useContext(SheetBar) !== undefined;
  // Drawn as the fullest week on what it works, and a light one on what helps, to be told apart.
  const sets = useMemo(() => Object.fromEntries(MUSCLES.map((m) => [m, draft.main.includes(m) ? FULL : draft.also.includes(m) ? 3 : 0])) as Record<Muscle, number>, [draft]);

  return (
    <section ref={top} aria-label="What it works" className="scroll-mt-28 pb-4 lg:scroll-mt-20">
      <p className="lbl pb-3">Press a muscle to switch it: works, helps, off.</p>
      {/* Not while it saves: what was tapped then would be gone with the editor. */}
      <div inert={saving} className={cn("transition-opacity duration-200", !inSheet && "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-x-6", saving && "opacity-50")} {...over}>
        <div ref={host} className={cn(!inSheet && "sticky top-0")}>{sex && <MuscleBodies sex={sex} sets={sets} w={w} h={h} middle={standing(sex, w, h, 20)} under={under} onTap={turn} />}</div>
        <div ref={words} className={cn("flex flex-wrap *:scroll-mb-20", inSheet && "-mx-2.5 mt-3")}>
          {MUSCLES.map((m) => {
            const [main, also] = [draft.main.includes(m), draft.also.includes(m)];
            return (
              <Button
                key={m}
                type="button"
                data-muscle={m}
                variant={main ? "selected" : "subtle"}
                aria-pressed={main || (also && "mixed")}
                aria-label={`${MUSCLE_NAMES[m]}${main ? ", works" : also ? ", helps" : ""}`}
                onClick={() => turn(m)}
                className={cn("grid justify-items-start gap-0 *:[grid-area:1/1]", (also || m === under) && "text-text")}
              >
                <span>
                  {MUSCLE_NAMES[m]}
                  {also && " ½"}
                </span>
                {/* Room for the widest it gets, so the words after it stay under the finger. */}
                <span aria-hidden="true" className="invisible font-medium font-stretch-normal">{MUSCLE_NAMES[m]} ½</span>
                <span aria-hidden="true" className="invisible font-extrabold font-stretch-expanded">{MUSCLE_NAMES[m]}</span>
              </Button>
            );
          })}
        </div>
      </div>
      {/* The panel in Stats has no bar to put them in, and on a short window can hold less than all of this. */}
      <div className={cn("mt-2 flex flex-wrap items-center gap-x-6 gap-y-2", !inSheet && "sticky bottom-0 border-t border-raised bg-bg pt-3 pb-1")}>
        {mine && (
          <Button type="button" variant="ghost" disabled={saving} onClick={() => onSave(null)}>
            {guess ? "Use the app's guess" : "Remove my answer"}
          </Button>
        )}
        <SheetAction>
          {/* Not while it saves: it couldn't stop that, and the save would close the editor if opened again. */}
          <Button type="button" variant="ghost" disabled={saving} onClick={onCancel} className="mr-2.5">
            Cancel
          </Button>
          {/* An answer that is only the guess again isn't kept, so a better guess later on still reaches it. */}
          <Button
            ref={action}
            type="button"
            // Nobody comes here to leave a lift off, so that isn't the white block before a muscle is chosen.
            variant={nothing ? "ghost" : "primary"}
            loading={saving}
            onClick={() => onSave(guess && same(draft, guess) ? null : draft)}
            className={cn(!nothing && "min-w-[130px] flex-1")}
          >
            {nothing ? "Leave off the map" : "Save"}
          </Button>
        </SheetAction>
      </div>
    </section>
  );
}
