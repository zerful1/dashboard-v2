import { useEffect, useRef, useState } from "react";
import type { FoodLogEntry } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { parseDecimal } from "@/lib/number";
import type { useDiary } from "@/hooks/useDiary";
import { macrosOf } from "./DiaryList";
import { clockOf, instantOn } from "./meals";

export function EditEntrySheet({
  entry,
  onClose,
  update,
  remove,
}: {
  entry: FoodLogEntry | null;
  onClose: () => void;
  update: ReturnType<typeof useDiary>["updateEntry"];
  remove: ReturnType<typeof useDiary>["removeEntry"];
}) {
  const [raw, setRaw] = useState("");
  const [time, setTime] = useState("");
  // One action per opening: the exit animation keeps the sheet clickable, so a second tap would resend (as AmountStep).
  const acted = useRef(false);
  useEffect(() => {
    if (entry) {
      setRaw(String(entry.quantity));
      setTime(clockOf(entry.logged_at));
      acted.current = false;
    }
  }, [entry]);

  const parsed = parseDecimal(raw);
  const quantity = parsed !== null && parsed > 0 && parsed <= 100000 ? parsed : null;
  // The snapshot is linear in quantity; the server scales it the same way.
  const k = entry && quantity !== null ? quantity / entry.quantity : null;
  // Untouched, the time is left alone: the field has no seconds, and a past day's food was logged on a later date.
  const moved = entry !== null && time !== clockOf(entry.logged_at);

  return (
    <Sheet open={!!entry} onClose={onClose} title={entry ? entry.name : ""}>
      <div className="space-y-3">
        <Field
          label={entry?.unit === "g" ? "Amount (g)" : "Servings"}
          htmlFor="edit-amount"
          hint="To switch between grams and servings, delete this and add it again."
        >
          <Input id="edit-amount" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} />
        </Field>
        <p className="tnum text-sm text-muted">
          {entry && k !== null
            ? `${Math.round(entry.calories * k)} kcal · ${macrosOf({
                protein_g: entry.protein_g * k, carbs_g: entry.carbs_g * k, fat_g: entry.fat_g * k,
              })}`
            : "Enter an amount"}
        </p>
        <Field label="Time" htmlFor="edit-time">
          {/* No native look: iOS gives a time field its own width, past the sheet's edge. */}
          <Input id="edit-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="min-w-0 appearance-none" />
        </Field>
        <div className="flex gap-2 pt-1">
          <Button
            className="flex-1"
            disabled={quantity === null || (moved && time === "")}
            onClick={() => {
              if (!entry || quantity === null || acted.current) return;
              acted.current = true;
              const patch = {
                ...(quantity !== entry.quantity && { quantity }),
                ...(moved && { logged_at: instantOn(entry.date, time) }),
              };
              if (Object.keys(patch).length > 0) update.mutate({ id: entry.id, ...patch });
              onClose();
            }}
          >
            Save
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!entry || acted.current) return;
              acted.current = true;
              remove.mutate(entry.id);
              onClose();
            }}
          >
            Delete
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
