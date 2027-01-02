import { useEffect, useId, useRef, useState } from "react";
import { LIMITS, type FoodLogEntry } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Refused } from "@/components/ui/Refused";
import { n0, numberIn, refusal } from "@/lib/number";
import type { useDiary } from "@/hooks/useDiary";
import { macrosOf } from "./DiaryList";
import { clockOf, instantOn, timeLabel } from "./meals";
import { tooMuch } from "./tooMuch";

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

  const quantity = numberIn(raw, LIMITS.foodAmount);
  // The snapshot is linear in quantity; the server scales it the same way.
  const k = entry && quantity !== null ? quantity / entry.quantity : null;
  const why = refusal(raw, LIMITS.foodAmount, entry?.unit === "g" ? "g" : "servings") ?? (entry && k !== null ? tooMuch(entry, k) : undefined);
  // Untouched, the time is left alone: the field has no seconds, and a past day's food was logged on a later date.
  const moved = entry !== null && time !== clockOf(entry.logged_at);

  const grams = entry?.unit === "g";
  const hintId = useId();
  const form = useId();

  return (
    <Sheet open={!!entry} onClose={onClose} title={entry ? entry.name : ""}>
      <form
        id={form}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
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
        <div>
          <label htmlFor="edit-amount" className="lbl block">
            {grams ? "Amount" : "Servings"}
          </label>
          <div className="relative">
            <Input
              id="edit-amount"
              aria-label={grams ? "Amount (g)" : "Servings"}
              aria-invalid={why ? true : undefined}
              aria-describedby={why ? `${hintId} edit-why` : hintId}
              inputMode="decimal"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              className="figure h-[104px] pr-8 text-[112px] font-[250] tracking-[-0.045em]"
            />
            {grams && (
              <span aria-hidden="true" className="absolute right-0 bottom-3 text-xl text-muted">
                g
              </span>
            )}
          </div>
          <Refused id="edit-why">{why}</Refused>
          <p id={hintId} className="mt-1 text-muted">
            To switch between grams and servings, delete this and add it again.
          </p>
        </div>
        {entry && k !== null && !why ? (
          <div>
            <p>
              <span className="figure text-[44px] tracking-normal">{n0(entry.calories * k)}</span> kcal
            </p>
            <p className="tnum mt-2 text-muted">
              {macrosOf({ protein_g: entry.protein_g * k, carbs_g: entry.carbs_g * k, fat_g: entry.fat_g * k })}
            </p>
          </div>
        ) : (
          !why && <p className="text-muted">Enter an amount</p>
        )}
        <Field label={timeLabel(time)} htmlFor="edit-time">
          {/* No native look: iOS gives a time field its own width, past the sheet's edge. */}
          <Input id="edit-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="figure min-w-0 appearance-none text-[1.75rem] font-[350]" />
        </Field>
        <Button
          variant="ghost"
          className="text-negative decoration-negative"
          onClick={() => {
            if (!entry || acted.current) return;
            acted.current = true;
            remove.mutate(entry.id);
            onClose();
          }}
        >
          Delete
        </Button>
        <SheetAction>
          <Button type="submit" form={form} disabled={quantity === null || !!why || (moved && time === "")}>
            Save
          </Button>
        </SheetAction>
      </form>
    </Sheet>
  );
}
