import { useId, useState, type FormEvent } from "react";
import { CARDIO_NAME_MAX, LIMITS, type CardioEntry } from "@dashboard/shared";
import type { CardioInput } from "@/api/gym";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { numberIn, refusal } from "@/lib/number";

const FIELDS = [
  { key: "distance_miles", label: "Distance", unit: "mi", limit: LIMITS.cardioOther },
  { key: "duration_minutes", label: "Duration", unit: "min", limit: LIMITS.cardioMinutes },
  { key: "speed", label: "Speed", unit: "mph", limit: LIMITS.cardioOther },
  { key: "incline", label: "Incline", unit: "%", limit: LIMITS.cardioOther },
  { key: "calories_burned", label: "Calories", unit: "kcal", limit: LIMITS.cardioKcal },
] as const;
type Key = (typeof FIELDS)[number]["key"];

/** Minutes and calories are kept whole. */
const whole = (n: number | null) => (n === null ? null : Math.round(n));

const boxes = (entry: CardioEntry | null) => ({
  exercise: entry?.exercise ?? "",
  numbers: Object.fromEntries(FIELDS.map(({ key }) => [key, String(entry?.[key] ?? "")])) as Record<Key, string>,
});

/** A new cardio entry, or one being put right. */
export function CardioSheet({ entry = null, open, onClose, saving, onSave }: {
  entry?: CardioEntry | null;
  open: boolean;
  onClose: () => void;
  saving: boolean;
  onSave: (fields: CardioInput, onSaved: () => void) => void;
}) {
  // Held outside the sheet, so closing it keeps what was typed.
  const [typed, setTyped] = useState(() => boxes(entry));
  const read = Object.fromEntries(FIELDS.map((f) => [f.key, numberIn(typed.numbers[f.key], f.limit)])) as Record<Key, number | null>;
  const valid = !!typed.exercise.trim() && !FIELDS.some(({ key, limit }) => refusal(typed.numbers[key], limit));

  const form = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || saving) return;
    onSave(
      {
        ...read,
        exercise: typed.exercise.trim(),
        duration_minutes: whole(read.duration_minutes),
        calories_burned: whole(read.calories_burned),
      },
      // Only once saved: a failure leaves the sheet as it was, to try again.
      () => {
        setTyped(boxes(null));
        onClose();
      },
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title={entry?.exercise ?? "Cardio"}>
      <form id={form} onSubmit={submit}>
        <label htmlFor="cardio-exercise" className="lbl block">
          Exercise
        </label>
        <Input
          id="cardio-exercise"
          placeholder="e.g. Treadmill"
          maxLength={CARDIO_NAME_MAX}
          value={typed.exercise}
          onChange={(e) => setTyped((was) => ({ ...was, exercise: e.target.value }))}
          aria-label="Cardio exercise"
          enterKeyHint="next"
          onKeyDown={(e) => {
            // On to the numbers: from here it would be logged without them.
            if (e.key !== "Enter") return;
            e.preventDefault();
            document.getElementById(`cardio-${FIELDS[0].key}`)?.focus();
          }}
        />
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 large-text:grid-cols-1">
          {FIELDS.map(({ key, ...field }) => (
            <NumberField
              key={key}
              id={`cardio-${key}`}
              {...field}
              value={typed.numbers[key]}
              onChange={(value) => setTyped((was) => ({ ...was, numbers: { ...was.numbers, [key]: value } }))}
            />
          ))}
        </div>
      </form>
      {/* POST /api/cardio creates the session itself, so no "log a set first" guard. */}
      <SheetAction>
        <Button type="submit" form={form} className="w-full" disabled={!valid} loading={saving}>
          {entry ? "Save" : "Log cardio"}
        </Button>
      </SheetAction>
    </Sheet>
  );
}
