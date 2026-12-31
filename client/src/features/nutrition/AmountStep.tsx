import { useEffect, useId, useRef, useState } from "react";
import { buildEntryInput, LIMITS, type FoodChoice } from "@dashboard/shared";
import type { DiaryEntryInput, FoodLogUnit } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { SheetAction } from "@/components/ui/SheetAction";
import { useWide } from "@/hooks/useWide";
import { n0, numberIn, refusal } from "@/lib/number";
import { brandLabel } from "./brandLabel";
import { LABEL_ROWS } from "./LabelStrip";
import { macrosOf } from "./DiaryList";
import { clockOf, instantOn, timeLabel } from "./meals";
import { tooMuch } from "./tooMuch";

/** One tap instead of typing: the usual amounts of each unit. */
const QUICK = {
  g: [50, 100, 150, 200].map((n) => ({ n, text: `${n}`, name: `${n} g` })),
  serving: [0.5, 1, 1.5, 2].map((n, i) => ({ n, text: ["½", "1", "1½", "2"][i]!, name: `${n} ${n === 1 ? "serving" : "servings"}` })),
};

export function AmountStep({
  choice,
  date,
  initial,
  startTime,
  onAdd,
  onBack,
  onFixLabel,
}: {
  choice: FoodChoice;
  date: string;
  /** The amount last logged, when the food has been eaten before, and the serving it was of. */
  initial?: { quantity: number; unit: FoodLogUnit; serving?: number };
  /** "HH:MM" for a past day's food, which has to say when it was eaten. Today's starts at the time now, and is only sent if changed. */
  startTime?: string;
  onAdd: (input: DiaryEntryInput) => void;
  onBack: () => void;
  /** For a scanned food: types the packet's own figures over the ones found. */
  onFixLabel?: () => void;
}) {
  const wide = useWide();
  const name = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLInputElement>(null);
  // The list the food was picked from has gone. On a phone the box would bring the keyboard up over the usual amounts.
  useEffect(() => (wide ? box : name).current?.focus({ preventScroll: true }), [wide]);

  const [servingIdx, setServingIdx] = useState(initial?.serving ?? 0);
  const picked = choice.servings[servingIdx] ?? choice.servings[0]!;
  // Grams need either per-100 g values or the serving's weight.
  const canWeigh = choice.per100g !== null || picked.grams > 0;

  const [unit, setUnit] = useState<FoodLogUnit>(() => initial?.unit ?? (choice.per100g ? "g" : "serving"));
  const effectiveUnit: FoodLogUnit = unit === "g" && !canWeigh ? "serving" : unit;
  const [raw, setRaw] = useState(() => String(initial?.quantity ?? (effectiveUnit === "g" ? 100 : 1)));

  // The clock's until it is touched.
  const [typedTime, setTypedTime] = useState<string | null>(null);
  const time = typedTime ?? startTime ?? clockOf(new Date().toISOString());

  const form = useId();
  // One add per step: the exit animation keeps this clickable, so a double tap would log twice.
  const added = useRef(false);

  const quantity = numberIn(raw, LIMITS.foodAmount);
  const input = quantity === null ? null : buildEntryInput(choice, picked, quantity, effectiveUnit, date);
  const why = refusal(raw, LIMITS.foodAmount, effectiveUnit === "g" ? "g" : "servings") ?? (input ? tooMuch(input) : undefined);
  const ready = why ? null : input;

  const switchUnit = (next: FoodLogUnit) => {
    setUnit(next);
    setRaw(next === "g" ? "100" : "1");
  };

  return (
    <form
      id={form}
      className="space-y-3 pt-2 short:space-y-1.5 short:pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || time === "" || added.current) return;
        added.current = true;
        onAdd(typedTime === null && startTime === undefined ? ready : { ...ready, logged_at: instantOn(date, time) });
      }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h3 ref={name} tabIndex={-1} className="text-lg leading-tight font-bold outline-hidden">
            {choice.name}
          </h3>
          {choice.brand && <p className="text-[0.8125rem] text-muted">{brandLabel(choice.brand)}</p>}
        </div>
        <Button variant="ghost" className="justify-end" onClick={onBack}>
          Back
        </Button>
      </div>

      <div className="-mx-2.5 flex gap-1">
        <Button variant={effectiveUnit === "g" ? "selected" : "subtle"} aria-pressed={effectiveUnit === "g"} disabled={!canWeigh} onClick={() => switchUnit("g")} className="justify-start">
          g
        </Button>
        <Button variant={effectiveUnit === "serving" ? "selected" : "subtle"} aria-pressed={effectiveUnit === "serving"} onClick={() => switchUnit("serving")}>
          Serving
        </Button>
      </div>

      {effectiveUnit === "serving" && choice.servings.length > 1 && (
        <Select
          aria-label="Serving size"
          value={servingIdx}
          onChange={(e) => setServingIdx(Number(e.target.value))}
          className="border-b border-dim text-base font-medium focus:border-accent"
        >
          {choice.servings.map((s, i) => (
            <option key={`${s.label}-${i}`} value={i}>
              {s.label}
            </option>
          ))}
        </Select>
      )}

      {/* The time beside the amount: under it all, a short window hid it behind Add. Its width is set, as Safari's own is 260 px. */}
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-x-5 large-text:grid-cols-1 large-text:gap-y-3">
        <Field label={effectiveUnit === "g" ? "Amount (g)" : "Servings"} htmlFor="amount" error={why}>
          <Input
            ref={box}
            id="amount"
            inputMode="decimal"
            autoComplete="off"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            className="figure h-18 text-[64px] font-[275] short:h-15 short:text-[52px]"
          />
        </Field>
        <Field label={timeLabel(time)} htmlFor="amount-time">
          {/* No native look: iOS gives a time field its own width, past the sheet's edge. */}
          <Input
            id="amount-time"
            type="time"
            value={time}
            onChange={(e) => setTypedTime(e.target.value)}
            className="figure h-18 min-w-0 appearance-none pt-7 text-[1.75rem] font-[350] short:h-15 short:pt-5"
          />
        </Field>
      </div>

      <div className="-mx-2.5 flex flex-wrap gap-1">
        {QUICK[effectiveUnit].map((a) => (
          <Button
            key={a.n}
            variant={quantity === a.n ? "selected" : "subtle"}
            aria-label={a.name}
            aria-pressed={quantity === a.n}
            onClick={() => setRaw(String(a.n))}
            className="tnum min-w-14 justify-start"
          >
            {a.text}
          </Button>
        ))}
      </div>

      {ready ? (
        <>
          <div>
            <p className="figure text-[34px]">{`${n0(ready.calories)} kcal`}</p>
            <p className="tnum mt-2 text-[0.9375rem]">{macrosOf(ready)}</p>
          </div>
          {/* The label nutrients, unknown as "—", never as 0. */}
          <p className="tnum text-sm text-muted">
            {LABEL_ROWS.map((r, i) => {
              const v = ready[r.key];
              return `${i ? r.label.toLowerCase() : r.label} ${v === null ? "—" : `${v.toFixed(r.dp)} g`}`;
            }).join(", ")}
          </p>
        </>
      ) : (
        !why && <p className="text-muted">Enter an amount</p>
      )}

      {onFixLabel && (
        <Button variant="ghost" className="text-muted decoration-dim hover:text-text" onClick={onFixLabel}>
          Fix the label
        </Button>
      )}

      <SheetAction pinned>
        <Button type="submit" form={form} className="w-full" disabled={!ready || time === ""}>
          Add
        </Button>
      </SheetAction>
    </form>
  );
}
