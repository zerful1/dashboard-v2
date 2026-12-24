import { useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import type { HabitSummary } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { HabitPatch } from "@/api/habits";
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
  onSave: (patch: HabitPatch) => void;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(habit.name);
  const [emoji, setEmoji] = useState(habit.emoji ?? "");
  const [asking, setAsking] = useState(false);
  const cross = useRef<HTMLButtonElement>(null);

  // Saved on leaving a field, so tapping Done (which takes focus first) keeps an edit; blank restores the old name.
  function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(habit.name);
      return;
    }
    const nextEmoji = emoji.trim() || null;
    if (trimmed !== habit.name || nextEmoji !== habit.emoji) onSave({ name: trimmed, emoji: nextEmoji });
  }
  // Enter, or a phone keyboard's Done, leaves the field, which saves it.
  const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    }
  };
  function keep() {
    flushSync(() => setAsking(false));
    cross.current?.focus();
  }

  return (
    <div role="listitem" className="min-h-[126px] border-t border-raised py-3">
      {asking ? (
        <>
          <p className="pt-2 font-semibold [overflow-wrap:anywhere]">Delete {habit.name} and its history?</p>
          <div className="mt-2 flex gap-6">
            <Button variant="ghost" className="text-negative decoration-negative" onClick={onDelete}>
              Delete
            </Button>
            <Button variant="ghost" autoFocus onClick={keep}>
              Keep
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex gap-2.5">
            <Input aria-label={`Emoji for ${habit.name}`} value={emoji} maxLength={16} disabled={locked}
              onChange={(e) => setEmoji(e.target.value)} onBlur={save} onKeyDown={blurOnEnter} className="w-[58px] shrink-0 text-center" />
            <Input aria-label={`Name for ${habit.name}`} value={name} maxLength={40} disabled={locked} enterKeyHint="done"
              onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={blurOnEnter} className="min-w-0 flex-1 font-bold" />
          </div>
          <div className="mt-1 flex items-center">
            <PerWeekSelect label={`How often for ${habit.name}`} value={habit.per_week} disabled={locked}
              onChange={(per_week) => onSave({ per_week })} bare className="mr-auto min-w-0 flex-1" />
            <button type="button" aria-label={`Move ${habit.name} up`} disabled={locked || !canMove || first}
              onClick={() => onMove(-1)} className={ICON}>
              <svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M1 9l7-7 7 7" />
              </svg>
            </button>
            <button type="button" aria-label={`Move ${habit.name} down`} disabled={locked || !canMove || last}
              onClick={() => onMove(1)} className={ICON}>
              <svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M1 1l7 7 7-7" />
              </svg>
            </button>
            <button ref={cross} type="button" aria-label={`Delete ${habit.name}`} disabled={locked} onClick={() => setAsking(true)} className={ICON}>
              <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M1 1l14 14M15 1L1 15" />
              </svg>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
