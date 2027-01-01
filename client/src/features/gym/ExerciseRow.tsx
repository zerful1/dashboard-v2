import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { setCell } from "@dashboard/shared";
import type { Exercise, WorkoutSet } from "@dashboard/shared";
import { MoveButtons } from "@/components/ui/MoveButtons";
import { cn } from "@/lib/cn";
import { FOCUS } from "@/lib/focus";
import { plural } from "@/lib/number";
import { topSet } from "./topSet";

interface Props {
  exercise: Exercise;
  lastSets: WorkoutSet[];
  todaySets: WorkoutSet[];
  editMode: boolean;
  onOpen: () => void;
  onDelete: () => void;
  onRename: () => void;
  /** At the top or the bottom of the list, in edit mode. */
  first: boolean;
  last: boolean;
  onMove: (by: -1 | 1) => void;
  /** Last time is not in (loading or failed): say nothing rather than "No history". */
  lastUnknown?: boolean;
  /** How far east the stop sits, in px: heavier lifts further. */
  x?: number;
  /** Where its words start, clear of the road to the stops either side. */
  words?: number;
  /** The next one to do. */
  next?: boolean;
  /** The one in the desktop's panel; undefined on a phone, where a stop opens a sheet. */
  selected?: boolean;
}

export function ExerciseRow({
  exercise,
  lastSets,
  todaySets,
  editMode,
  onOpen,
  onDelete,
  onRename,
  first,
  last,
  onMove,
  lastUnknown = false,
  x = 18,
  words = x + 24,
  next = false,
  selected,
}: Props) {
  if (editMode) {
    return <EditRow exercise={exercise} onDelete={onDelete} onRename={onRename} first={first} last={last} onMove={onMove} />;
  }

  const done = todaySets.length > 0;
  const top = done ? topSet(todaySets) : topSet(lastSets);
  const count = plural(todaySets.length, "set");
  const figure = top ? setCell(top) : "";
  const spoken = done
    ? `done, ${count}, top ${figure}`
    : top
      ? `last time ${figure}`
      : lastUnknown
        ? ""
        : "No history";

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={spoken ? `${exercise.exercise_name}, ${spoken}` : exercise.exercise_name}
      aria-current={next ? "step" : undefined}
      aria-pressed={selected}
      className={cn("group relative flex min-h-[76px] w-full items-center py-1.5 text-left", FOCUS)}
    >
      <span
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-y-0 -inset-x-2", selected ? "bg-accent/10" : "lg:group-hover:bg-accent/5")}
      />
      <i
        data-node={next ? "here" : done ? "passed" : "ahead"}
        data-part="mark"
        aria-hidden="true"
        style={{ left: x }}
        className={cn(
          "absolute top-1/2 h-[15px] w-[15px] -translate-1/2 rounded-full border-[1.5px]",
          done ? "border-accent bg-accent" : "border-dim bg-bg",
        )}
      />
      <span
        className={cn("relative min-w-0 flex-1 lg:halo", selected ? "halo-tint-10" : "lg:group-hover:halo-tint-5")}
        style={{ marginLeft: words }}
      >
        <span
          className={cn(
            "block leading-tight [overflow-wrap:anywhere]",
            next ? "text-[min(1.3125rem,7.5vw)] font-extrabold font-stretch-[115%]" : "text-[1.0625rem] font-bold",
          )}
        >
          {exercise.exercise_name}
        </span>
        {top ? (
          <span className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <span className={cn("figure text-[1.6875rem] leading-none font-[350]", done ? "text-text" : "text-muted")}>{figure}</span>
            {done && <span className="lbl">{count}</span>}
          </span>
        ) : (
          // The space keeps the stop's height while last time loads.
          <span className="lbl mt-1 block leading-[27px]">{lastUnknown ? "\u00a0" : "No history"}</span>
        )}
      </span>
    </button>
  );
}

/** A row in edit mode; only the grip starts a drag (touch-action: none), so touches elsewhere still scroll. */
function EditRow({ exercise, onDelete, onRename, first, last, onMove }: Pick<Props, "exercise" | "onDelete" | "onRename" | "first" | "last" | "onMove">) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: exercise.id });
  return (
    <div
      ref={setNodeRef}
      data-exercise-row
      data-row
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("flex min-h-[58px] items-center border-t border-raised large-text:flex-wrap", isDragging && "relative z-10 bg-bg")}
    >
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag ${exercise.exercise_name}`}
        className="flex h-11 w-11 shrink-0 cursor-grab touch-none items-center text-muted active:cursor-grabbing large-text:mr-auto large-text:w-[56px]"
      >
        <svg width="16" height="12" viewBox="0 0 16 12" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M0 1h16M0 6h16M0 11h16" />
        </svg>
      </button>
      {/* Dotted underline signals the name is editable without a second control. Large text leaves no room beside it, so it goes above. */}
      <button
        type="button"
        onClick={onRename}
        aria-label={`Rename ${exercise.exercise_name}`}
        className="min-h-11 min-w-0 flex-1 py-2 text-left text-[1.0625rem] leading-tight font-bold [overflow-wrap:anywhere] large-text:-order-1 large-text:basis-full"
      >
        <span className="underline decoration-dim decoration-dotted underline-offset-[6px]">{exercise.exercise_name}</span>
      </button>
      <MoveButtons name={exercise.exercise_name} first={first} last={last} onMove={onMove} className="w-10 large-text:w-[56px]" />
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Delete ${exercise.exercise_name}`}
        className="flex h-11 w-11 shrink-0 items-center justify-end pr-1 text-muted hover:text-negative large-text:w-[56px]"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M1 1l8 8M9 1L1 9" />
        </svg>
      </button>
    </div>
  );
}
