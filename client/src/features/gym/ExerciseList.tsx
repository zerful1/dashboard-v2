import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { type Exercise, type LastTime, type WorkoutSet } from "@dashboard/shared";
import { Arrow } from "@/components/ui/Arrow";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { sayMoved } from "@/components/ui/MoveButtons";
import { useOneTap } from "@/hooks/useOneTap";
import { useWide } from "@/hooks/useWide";
import { cn } from "@/lib/cn";
import { canonicalName, LIFT_BOX, suggestNames } from "@/lib/exerciseNames";
import { intoView } from "@/lib/intoView";
import { takesFocus } from "@/lib/focusBack";
import { ExerciseRow } from "./ExerciseRow";
import { GymRoad } from "./GymRoad";
import { topSet } from "./topSet";

interface Props {
  exercises: Exercise[];
  sets: WorkoutSet[];
  lastTimes: ReadonlyMap<string, LastTime>;
  editMode: boolean;
  onOpen: (e: Exercise) => void;
  onDelete: (id: string) => void;
  onReorder: (orderedIds: string[]) => void;
  onRename: (name: string) => void;
  /** Rejects if the name could not be saved. */
  onAdd: (name: string) => Promise<unknown> | void;
  /** Every exercise name in the user's history, to suggest while adding. */
  historyNames: string[];
  /** Last time is not in (loading or failed): the rows must not claim there is none. */
  lastUnknown?: boolean;
  /** Today's sets are not in (loading or failed): mark no stop as next. */
  todayUnknown?: boolean;
  /** The exercise in the desktop's panel. */
  selectedId?: string;
  /** What edit mode is headed. */
  title?: string;
  /** Opens edit mode, for a day with nothing on it yet. */
  onEdit?: () => void;
  /** Leaves edit mode. */
  onDone?: () => void;
  /** The stops after the exercises, on the road's near side. `--after` is where the words of the first are clear of it. */
  children?: ReactNode;
}

export function ExerciseList({
  exercises,
  sets,
  lastTimes,
  editMode,
  onOpen,
  onDelete,
  onReorder,
  onRename,
  onAdd,
  historyNames,
  lastUnknown = false,
  todayUnknown = false,
  selectedId,
  title = "Edit exercises",
  onEdit,
  onDone,
  children,
}: Props) {
  const [newName, setNewName] = useState("");
  /** The exercise being dragged has left its own place. */
  const away = useRef(false);
  // One for all of edit mode: an add or a delete puts another control under the finger.
  const oneTap = useOneTap();
  const wide = useWide();
  const addId = useId();

  // Names from history, so a near-miss spelling cannot split one exercise's history in two.
  const suggestions = suggestNames(historyNames, newName, exercises.map((e) => e.exercise_name));
  const add = (name: string) => {
    if (!oneTap()) return;
    // Stats match names exactly, so a name differing from history only in case takes the history's spelling.
    const saved = onAdd(canonicalName(historyNames, name));
    setNewName("");
    // A failed save gives the name back, unless something else has been typed by then.
    Promise.resolve(saved).catch(() => setNewName((now) => now || name));
  };

  // Maps, here and in useLastTimes: a lift can have any name, and a plain object has a "constructor" already.
  const today = new Map<string, WorkoutSet[]>();
  for (const s of sets) today.set(s.exercise_name, [...(today.get(s.exercise_name) ?? []), s]);
  const next = todayUnknown ? undefined : exercises.find((e) => !today.has(e.exercise_name));

  // The road wanders by weight, scaled so the heaviest still leaves room for its name.
  const kg = exercises.map((e) => {
    const top = topSet(today.get(e.exercise_name) ?? lastTimes.get(e.exercise_name)?.sets ?? []);
    return top && !top.is_bodyweight ? top.weight_kg : 0;
  });
  const scale = Math.min(wide ? 1.6 : 1.12, (wide ? 184 : 112) / Math.max(1, ...kg));
  const east = kg.map((v) => Math.round(18 + v * scale));
  // On its way to a stop further east the road leans over this one's words, by two fifths of the way where they end.
  const wordsAt = (x: number, ...beside: number[]) => Math.round(Math.max(x + 24, x + 12 + 0.4 * (Math.max(x, ...beside) - x)));
  const words = east.map((x, i) => wordsAt(x, east[i - 1] ?? 0, east[i + 1] ?? 0));

  // Pointer covers mouse and touch; the keyboard keeps reordering open to anyone without either.
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const nameOf = (id: string | number) => exercises.find((e) => e.id === id)?.exercise_name ?? "Exercise";

  // reorder takes the FINAL ordering, so a drag is one request on drop, never one per row passed.
  const reorder = (from: number, to: number) => onReorder(arrayMove(exercises.map((e) => e.id), from, to));
  const drop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const at = (id: string | number) => exercises.findIndex((e) => e.id === id);
    reorder(at(active.id), at(over.id));
  };
  const move = (i: number, by: -1 | 1) => {
    if (!oneTap()) return;
    reorder(i, i + by);
    sayMoved(exercises[i]!.exercise_name, by, exercises[i + by]!.exercise_name);
  };

  const rows = exercises.map((e, i) => (
    <ExerciseRow
      key={e.id}
      exercise={e}
      lastSets={lastTimes.get(e.exercise_name)?.sets ?? []}
      lastUnknown={lastUnknown}
      todaySets={today.get(e.exercise_name) ?? []}
      editMode={editMode}
      x={east[i]}
      words={words[i]}
      next={e.id === next?.id}
      selected={wide ? e.id === selectedId : undefined}
      onOpen={() => onOpen(e)}
      onDelete={() => oneTap() && onDelete(e.id)}
      onRename={() => onRename(e.exercise_name)}
      first={i === 0}
      last={i === exercises.length - 1}
      onMove={(by) => move(i, by)}
    />
  ));

  if (!editMode) {
    // The road stands where the weights put it, so with none known yet it waits a moment for them.
    const unweighed = lastUnknown && !kg.some(Boolean);
    return (
      // The road runs behind the stops' words, so they carry the halo on a desktop too.
      <div className={cn("relative lg:halo", unweighed && "hold-back")} style={{ "--after": `${wordsAt(18, east.at(-1) ?? 0)}px` } as CSSProperties}>
        <GymRoad />
        {rows}
        {exercises.length === 0 && (
          <div className="relative flex min-h-[92px] flex-col justify-center pl-11">
            <i
              data-node="here"
              aria-hidden="true"
              className="absolute top-1/2 left-[18px] h-[15px] w-[15px] -translate-1/2 rounded-full border-[1.5px] border-dim bg-bg"
            />
            <p className="text-muted">No exercises on this day yet</p>
            <Button variant="ghost" className="self-start" onClick={onEdit}>
              Add exercises
              <Arrow />
            </Button>
          </div>
        )}
        {children}
      </div>
    );
  }

  return (
    <div className="lg:max-w-[760px]">
      <div className="flex items-center justify-between gap-4 pb-1">
        <h2 ref={takesFocus} tabIndex={-1} className="place min-w-0 text-[30px] outline-hidden [overflow-wrap:anywhere] lg:text-[38px]">
          {title}
        </h2>
        {onDone && (
          <Button variant="ghost" onClick={onDone} aria-label="Done editing">
            Done
          </Button>
        )}
      </div>

      {/* A block behind the rows keeps the land's lines off the list. */}
      <div className="bg-bg">
        {/* Vertical and inside the list: sideways drag would reach past the screen's edge (CLAUDE.md). */}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={drop}
          accessibility={{
            announcements: {
              onDragStart: ({ active }) => {
                away.current = false;
                return `Picked up ${nameOf(active.id)}.`;
              },
              onDragOver: ({ active, over }) => {
                // Comes at once for its own place too, and would talk over "Picked up".
                if (over?.id === active.id) return away.current ? `${nameOf(active.id)} is back in its place.` : undefined;
                away.current = true;
                return over ? `${nameOf(active.id)} is over ${nameOf(over.id)}.` : `${nameOf(active.id)} is over no position.`;
              },
              onDragEnd: ({ active, over }) =>
                over ? `${nameOf(active.id)} dropped at ${nameOf(over.id)}'s place.` : `${nameOf(active.id)} dropped.`,
              onDragCancel: ({ active }) => `Moving ${nameOf(active.id)} cancelled.`,
            },
          }}
        >
          <SortableContext items={exercises.map((e) => e.id)} strategy={verticalListSortingStrategy}>
            {rows}
          </SortableContext>
        </DndContext>
      </div>

      <div className="border-t border-raised pt-4">
        <label htmlFor={addId} className="lbl block">
          Add an exercise
        </label>
        <div className="flex items-end gap-4 large-text:flex-wrap large-text:gap-y-0">
          <Input
            id={addId}
            placeholder="Exercise name"
            {...LIFT_BOX}
            value={newName}
            aria-label="New exercise name"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newName.trim()) add(newName.trim());
            }}
          />
          <Button variant="ghost" disabled={!newName.trim()} onClick={() => add(newName.trim())} aria-label="Add exercise">
            Add
          </Button>
        </div>
        {suggestions.length > 0 && (
          <ul ref={intoView} aria-label="Suggestions" className="mt-2 flex flex-wrap gap-x-6">
            {suggestions.map((n) => (
              <li key={n}>
                <Button variant="ghost" onClick={() => add(n)} className="text-left">
                  {n}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
