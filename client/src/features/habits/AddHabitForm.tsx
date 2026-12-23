import { useState, type FormEvent } from "react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import type { HabitPatch } from "@/api/habits";
import { PerWeekSelect } from "./PerWeekSelect";

/** Adding a habit; no hairline of its own, since in edit mode it sits under the list's closing one. */
export function AddHabitForm({ first, onAdd }: { first: boolean; onAdd: (habit: Required<HabitPatch>) => void }) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("");
  const [perWeek, setPerWeek] = useState<number | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onAdd({ name: trimmed, emoji: emoji.trim() || null, per_week: perWeek });
    setName("");
    setEmoji("");
    setPerWeek(null);
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="lbl">{first ? "Your first habit" : "Add a habit"}</div>
      {first && <p className="text-sm text-muted">Add a habit, then tick it off from Home.</p>}
      <div className="flex gap-2">
        <Input aria-label="Emoji (optional)" placeholder="🙂" value={emoji} maxLength={16}
          onChange={(e) => setEmoji(e.target.value)} className="w-14 text-center" />
        <Input aria-label="Habit name" placeholder="e.g. Stretch 10 min" value={name} maxLength={40}
          onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1" />
      </div>
      <PerWeekSelect label="How often" value={perWeek} onChange={setPerWeek} className="w-full" />
      <Button type="submit" className="w-full" disabled={!name.trim()}>
        Add habit
      </Button>
    </form>
  );
}
