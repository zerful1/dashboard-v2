import { useRef, useState } from "react";
import { buildEntryInput, resolveLabelNutrients, resolveMacros, type FoodChoice } from "@dashboard/shared";
import type { DiaryEntryInput, FoodLogUnit } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { SheetAction } from "@/components/ui/SheetAction";
import { parseDecimal } from "@/lib/number";
import { brandLabel } from "./brandLabel";
import { LABEL_ROWS } from "./LabelStrip";

const MAX_AMOUNT = 100000;
/** One tap instead of typing: the usual amounts of each unit. */
const QUICK = {
  g: [50, 100, 150, 200].map((n) => ({ n, text: `${n}`, name: `${n} g` })),
  serving: [0.5, 1, 1.5, 2].map((n, i) => ({ n, text: ["½", "1", "1½", "2"][i]!, name: `${n} ${n === 1 ? "serving" : "servings"}` })),
};

export function AmountStep({
  choice,
  date,
  initial,
  onAdd,
  onBack,
}: {
  choice: FoodChoice;
  date: string;
  /** The amount last logged, when the food came from Recent, and the serving it was of. */
  initial?: { quantity: number; unit: FoodLogUnit; serving?: number };
  onAdd: (input: DiaryEntryInput) => void;
  onBack: () => void;
}) {
  const [servingIdx, setServingIdx] = useState(initial?.serving ?? 0);
  const picked = choice.servings[servingIdx] ?? choice.servings[0]!;
  // Grams need either per-100 g values or the serving's weight.
  const canWeigh = choice.per100g !== null || picked.grams > 0;

  const [unit, setUnit] = useState<FoodLogUnit>(() => initial?.unit ?? (choice.per100g ? "g" : "serving"));
  const effectiveUnit: FoodLogUnit = unit === "g" && !canWeigh ? "serving" : unit;
  const [raw, setRaw] = useState(() => String(initial?.quantity ?? (effectiveUnit === "g" ? 100 : 1)));

  // One add per step: the exit animation keeps this clickable, so a double tap would log twice.
  const added = useRef(false);

  const parsed = parseDecimal(raw);
  const quantity = parsed !== null && parsed > 0 && parsed <= MAX_AMOUNT ? parsed : null;
  const m = quantity === null ? null : resolveMacros(choice, picked, quantity, effectiveUnit);
  const labels = quantity === null ? null : resolveLabelNutrients(choice, picked, quantity, effectiveUnit);

  const switchUnit = (next: FoodLogUnit) => {
    setUnit(next);
    setRaw(next === "g" ? "100" : "1");
  };

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-lg leading-tight font-bold">{choice.name}</p>
          {choice.brand && <p className="text-[13px] text-muted">{brandLabel(choice.brand)}</p>}
        </div>
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>

      <div className="-mx-2.5 flex gap-1">
        <Button variant={effectiveUnit === "g" ? "selected" : "subtle"} aria-pressed={effectiveUnit === "g"} disabled={!canWeigh} onClick={() => switchUnit("g")}>
          g
        </Button>
        <Button variant={effectiveUnit === "serving" ? "selected" : "subtle"} aria-pressed={effectiveUnit === "serving"} onClick={() => switchUnit("serving")}>
          Serving
        </Button>
      </div>

      {effectiveUnit === "serving" && choice.servings.length > 1 && (
        <select
          aria-label="Serving size"
          value={servingIdx}
          onChange={(e) => setServingIdx(Number(e.target.value))}
          className="min-h-12 w-full border-b border-dim bg-bg text-base font-medium text-text focus:border-accent"
        >
          {choice.servings.map((s, i) => (
            <option key={`${s.label}-${i}`} value={i}>
              {s.label}
            </option>
          ))}
        </select>
      )}

      <Field label={effectiveUnit === "g" ? "Amount (g)" : "Servings"} htmlFor="amount">
        <Input
          id="amount"
          inputMode="decimal"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="figure h-[72px] text-[64px]"
        />
      </Field>

      <div className="-mx-2.5 flex flex-wrap gap-1">
        {QUICK[effectiveUnit].map((a) => (
          <Button
            key={a.n}
            variant={quantity === a.n ? "selected" : "subtle"}
            aria-label={a.name}
            aria-pressed={quantity === a.n}
            onClick={() => setRaw(String(a.n))}
            className="tnum min-w-14"
          >
            {a.text}
          </Button>
        ))}
      </div>

      {m ? (
        <div>
          <p className="figure text-[34px]">{`${Math.round(m.kcal)} kcal`}</p>
          <p className="tnum mt-2 text-[15px]">{`${Math.round(m.p)} g protein, ${Math.round(m.c)} g carbs, ${Math.round(m.f)} g fat`}</p>
        </div>
      ) : (
        <p className="text-muted">Enter an amount</p>
      )}
      {labels && (
        // The label nutrients, unknown as "—", never as 0.
        <p className="tnum text-sm text-muted">
          {LABEL_ROWS.map((r, i) => {
            const v = labels[r.key];
            return `${i ? r.label.toLowerCase() : r.label} ${v === null ? "—" : `${v.toFixed(r.dp)} g`}`;
          }).join(", ")}
        </p>
      )}

      <SheetAction>
        <Button
          className="w-full"
          disabled={quantity === null}
          onClick={() => {
            if (quantity === null || added.current) return;
            added.current = true;
            onAdd(buildEntryInput(choice, picked, quantity, effectiveUnit, date));
          }}
        >
          Add
        </Button>
      </SheetAction>
    </div>
  );
}
