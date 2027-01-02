import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { MACHINE_NOTE_MAX } from "@dashboard/shared";
import { Input } from "@/components/ui/Input";
import type { useExerciseNotes } from "@/hooks/useExerciseNotes";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { cn } from "@/lib/cn";

const UNDERLINED = "underline decoration-1 underline-offset-[6px]";

/** How this machine is set up: a line under the exercise's name, pressed to write it. */
export function MachineNote({ exercise, notes, isLoading, save }: { exercise: string } & ReturnType<typeof useExerciseNotes>) {
  const note = notes?.find((n) => n.exercise_name === exercise)?.note ?? "";
  const [text, setText] = useState<string | null>(null);
  const line = useRef<HTMLButtonElement>(null);
  const wrote = useRef(false);
  const id = useId();
  const retry = useRetryFailed();
  const editing = text !== null;

  // Closing the field takes away what had focus, so it goes back to the line that opened it.
  useEffect(() => {
    if (!editing && wrote.current) line.current?.focus({ preventScroll: true });
    wrote.current = editing;
  }, [editing]);

  // Closing, or going on to the next exercise, saves what was typed. An emptied box is let be: only Save takes a note away.
  const leave = useRef(() => {});
  useEffect(() => {
    leave.current = () => {
      const next = text?.trim();
      if (next && next !== note && !save.isPending) save.mutate({ exercise_name: exercise, note: next });
    };
  });
  useEffect(() => () => leave.current(), []);

  // Not known is not none: saying "Add" over a note that didn't load would invite writing over it.
  if (!notes) {
    return isLoading ? (
      <div className="min-h-11" />
    ) : (
      <button type="button" onClick={retry} className={cn("flex min-h-11 items-center text-left text-muted decoration-dim", UNDERLINED)}>
        Couldn&apos;t load your note. Retry
      </button>
    );
  }

  if (!editing) {
    return (
      <button ref={line} type="button" onClick={() => setText(note)} className="group flex min-h-11 max-w-full items-center py-1.5 text-left text-[1.0625rem] leading-snug font-semibold">
        {note && <span className="sr-only">Machine note: </span>}
        <span className={cn("min-w-0 decoration-dim [overflow-wrap:anywhere] group-hover:text-text group-hover:decoration-text", UNDERLINED, !note && "text-muted")}>{note || "Add a machine note"}</span>
      </button>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = text.trim();
    if (next === note) setText(null);
    else save.mutate({ exercise_name: exercise, note: next }, { onSuccess: () => setText(null) });
  };
  return (
    <form onSubmit={submit} className="pb-2">
      <label htmlFor={id} className="lbl block">
        Machine note
      </label>
      <div className="flex items-end gap-4">
        <Input
          id={id}
          autoFocus
          maxLength={MACHINE_NOTE_MAX}
          placeholder="Seat 4, pin 7"
          enterKeyHint="done"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // The field's own Escape, not the sheet's.
            if (e.key !== "Escape") return;
            e.stopPropagation();
            setText(null);
          }}
          className="min-w-0 flex-1 text-[1.0625rem]"
        />
        <button type="submit" disabled={save.isPending} className={cn("min-h-12 shrink-0 px-1 font-bold disabled:text-dim", UNDERLINED)}>
          Save
        </button>
      </div>
    </form>
  );
}
