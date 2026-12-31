import type { FormEvent } from "react";
import { HABIT_EMOJI_MAX, HABIT_NAME_MAX } from "@dashboard/shared";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import type { HabitPatch } from "@/api/habits";
import { PerWeekSelect } from "./PerWeekSelect";

export type HabitDraft = { name: string; emoji: string; perWeek: number | null };

/** Adding a habit; the page draws the line over it in edit mode, and holds what is typed. */
export function AddHabitForm({ first, draft, onDraft, onAdd }: {
  first: boolean;
  draft: HabitDraft;
  onDraft: (draft: HabitDraft) => void;
  onAdd: (habit: Required<HabitPatch>) => void;
}) {
  const { name, emoji, perWeek } = draft;

  function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onAdd({ name: trimmed, emoji: emoji.trim() || null, per_week: perWeek });
  }

  return (
    <form onSubmit={submit} noValidate>
      <h2 className="place text-[1.1875rem]">{first ? "Your first habit" : "Add a habit"}</h2>
      {first && <p className="mt-1.5 text-muted">Add a habit, then tick it off from Home.</p>}
      <div className="mt-4 flex gap-2.5">
        <label className="w-[58px] shrink-0">
          <span className="lbl block">Emoji</span>
          <Input aria-label="Emoji (optional)" placeholder="🙂" value={emoji} maxLength={HABIT_EMOJI_MAX}
            onChange={(e) => onDraft({ ...draft, emoji: e.target.value })} className="text-center" />
        </label>
        <label className="min-w-0 flex-1">
          <span className="lbl block">Habit name</span>
          <Input aria-label="Habit name" placeholder="e.g. Stretch 10 min" value={name} maxLength={HABIT_NAME_MAX}
            onChange={(e) => onDraft({ ...draft, name: e.target.value })} />
        </label>
      </div>
      <div className="mt-4">
        <span aria-hidden="true" className="lbl block">How often</span>
        <PerWeekSelect label="How often" value={perWeek} onChange={(n) => onDraft({ ...draft, perWeek: n })} />
      </div>
      <Button type="submit" className="mt-5 w-full lg:w-auto" disabled={!name.trim()}>
        Add habit
      </Button>
    </form>
  );
}
