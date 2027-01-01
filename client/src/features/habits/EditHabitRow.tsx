import { useId, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { HABIT_EMOJI_MAX, HABIT_NAME_MAX, type HabitSummary } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MoveButtons } from "@/components/ui/MoveButtons";
import type { HabitPatch } from "@/api/habits";
import { useWide } from "@/hooks/useWide";
import { PerWeekSelect } from "./PerWeekSelect";

const ICON = "grid h-11 w-11 shrink-0 place-items-center text-muted hover:text-text disabled:opacity-30";

/** A habit in edit mode; fields get the full width and the controls their own line, for phones. */
export function EditHabitRow({ habit, first, last, locked, canMove, onSave, onMove, onDelete }: {
  habit: HabitSummary;
  first: boolean;
  last: boolean;
  /** Not saved yet: it has no server id to act on. */
  locked: boolean;
  /** False while a habit is being added: the new order would carry its temporary id. */
  canMove: boolean;
  /** Resolves once the save is over, failed or not. */
  onSave: (patch: HabitPatch) => Promise<unknown>;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
}) {
  // Null until typed in, and again once a save is over: the box then shows the habit, so a failed save puts it back.
  const [typedName, setName] = useState<string | null>(null);
  const [typedEmoji, setEmoji] = useState<string | null>(null);
  const name = typedName ?? habit.name;
  const emoji = typedEmoji ?? habit.emoji ?? "";
  const [asking, setAsking] = useState(false);
  const question = useId();
  const wide = useWide();
  const cross = useRef<HTMLButtonElement>(null);

  // Saved on leaving a field, so tapping Done (which takes focus first) keeps an edit; blank restores the old name.
  function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(null);
      return;
    }
    const nextEmoji = emoji.trim() || null;
    if (trimmed === habit.name && nextEmoji === habit.emoji) return;
    void onSave({ name: trimmed, emoji: nextEmoji }).then(() => {
      // What has been typed since stays.
      setName((now) => (now === typedName ? null : now));
      setEmoji((now) => (now === typedEmoji ? null : now));
    });
  }
  // Enter saves it where it is. A phone's Done leaves the field as well, which saves it and puts the keyboard away.
  const saveOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (wide) save();
    else e.currentTarget.blur();
  };
  function keep() {
    flushSync(() => setAsking(false));
    cross.current?.focus();
  }

  return (
    <div role="listitem" className="min-h-[126px] border-t border-raised py-3">
      {asking ? (
        <>
          <p id={question} className="pt-2 font-semibold [overflow-wrap:anywhere]">Delete {habit.name} and its history?</p>
          <div className="mt-2 flex gap-6">
            <Button variant="ghost" aria-describedby={question} className="text-negative decoration-negative" onClick={onDelete}>
              Delete
            </Button>
            <Button variant="ghost" aria-describedby={question} autoFocus onClick={keep}>
              Keep
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex gap-2.5">
            <Input aria-label={`Emoji for ${habit.name}`} value={emoji} maxLength={HABIT_EMOJI_MAX} disabled={locked}
              onChange={(e) => setEmoji(e.target.value)} onBlur={save} onKeyDown={saveOnEnter} className="w-[58px] shrink-0 text-center" />
            <Input aria-label={`Name for ${habit.name}`} value={name} maxLength={HABIT_NAME_MAX} disabled={locked} enterKeyHint="done"
              onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={saveOnEnter} className="min-w-0 flex-1 font-bold" />
          </div>
          {/* Large text leaves no room for both, so the buttons go under the words. */}
          <div className="mt-1 flex flex-wrap items-center">
            <PerWeekSelect label={`How often for ${habit.name}`} value={habit.per_week} disabled={locked}
              onChange={(per_week) => void onSave({ per_week })} bare className="max-w-full" />
            <span className="ml-auto flex items-center">
              <MoveButtons name={habit.name} first={first} last={last} disabled={locked || !canMove} onMove={onMove} />
              <button ref={cross} type="button" aria-label={`Delete ${habit.name}`} disabled={locked} onClick={() => setAsking(true)} className={ICON}>
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M1 1l14 14M15 1L1 15" />
                </svg>
              </button>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
