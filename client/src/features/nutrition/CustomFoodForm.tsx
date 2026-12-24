import type { ChangeEvent } from "react";
import type { FoodInput } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { SheetAction } from "@/components/ui/SheetAction";
import { parseDecimal } from "@/lib/number";

export const EMPTY_DRAFT = {
  basis: "100g" as "100g" | "serving",
  name: "", brand: "", servingDescription: "", servingGrams: "",
  kcal: "", protein: "", fat: "", carbs: "", fibre: "", sugar: "", satFat: "", salt: "",
};
type Draft = typeof EMPTY_DRAFT;
type TextKey = Exclude<keyof Draft, "basis">;

/** A label typed in by hand: per 100 g, or per serving for things with no known weight. */
export function CustomFoodForm({
  draft: f,
  setDraft,
  onNext,
  barcode = null,
}: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
  onNext: (food: FoodInput) => void;
  barcode?: string | null;
}) {
  const basis = f.basis;
  const setBasis = (next: Draft["basis"]) => setDraft({ ...f, basis: next });
  const set = (k: TextKey) => (e: ChangeEvent<HTMLInputElement>) => setDraft({ ...f, [k]: e.target.value });

  // Blank macros are 0; blank label nutrients are unknown.
  const macro = (s: string) => Math.max(0, parseDecimal(s) ?? 0);
  const label = (s: string) => {
    const n = parseDecimal(s);
    return n === null || n < 0 ? null : n;
  };
  const kcal = parseDecimal(f.kcal);
  // The server's limits, said here: a refusal there would come after the step had moved on.
  const weight = parseDecimal(f.servingGrams);
  const weightError =
    basis === "serving" && f.servingGrams.trim() !== "" && (weight === null || weight <= 0 || weight > 5000)
      ? "Above 0 and up to 5000, or leave it blank"
      : undefined;
  const valid = f.name.trim() !== "" && kcal !== null && kcal >= 0 && !weightError;

  const next = () => {
    if (!valid) return;
    const per100 = basis === "100g";
    const values = {
      kcal: kcal!, protein: macro(f.protein), fat: macro(f.fat), carbs: macro(f.carbs),
      fibre: label(f.fibre), sugar: label(f.sugar), satFat: label(f.satFat), salt: label(f.salt),
    };
    onNext({
      source: "manual",
      external_id: null,
      name: f.name.trim(),
      brand: f.brand.trim() || null,
      barcode,
      serving_description: per100 ? null : f.servingDescription.trim() || "1 serving",
      serving_grams: per100 ? null : label(f.servingGrams),
      kcal_per_serving: per100 ? null : values.kcal,
      protein_per_serving: per100 ? null : values.protein,
      fat_per_serving: per100 ? null : values.fat,
      carbs_per_serving: per100 ? null : values.carbs,
      kcal_per_100g: per100 ? values.kcal : null,
      protein_per_100g: per100 ? values.protein : null,
      fat_per_100g: per100 ? values.fat : null,
      carbs_per_100g: per100 ? values.carbs : null,
      fibre_per_100g: per100 ? values.fibre : null,
      sugar_per_100g: per100 ? values.sugar : null,
      sat_fat_per_100g: per100 ? values.satFat : null,
      salt_per_100g: per100 ? values.salt : null,
      fibre_per_serving: per100 ? null : values.fibre,
      sugar_per_serving: per100 ? null : values.sugar,
      sat_fat_per_serving: per100 ? null : values.satFat,
      salt_per_serving: per100 ? null : values.salt,
    });
  };

  // The unit sits on the line; the field's spoken name still carries it.
  const num = (id: TextKey, text: string, unit: string, big = false, error?: string) => (
    <Field label={text} htmlFor={`custom-${id}`} error={error}>
      <div className="relative">
        <Input
          id={`custom-${id}`}
          aria-label={text.endsWith("(optional)") ? `${text.replace("(optional)", "")}(${unit}, optional)` : `${text} (${unit})`}
          inputMode="decimal"
          // Field marks its own child, which here is the wrapper.
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `custom-${id}-error` : undefined}
          value={f[id]}
          onChange={set(id)}
          className={big ? "figure h-[72px] pr-12 text-[56px]" : "pr-6"}
        />
        <span aria-hidden="true" className="pointer-events-none absolute right-0 bottom-3 text-muted">
          {unit}
        </span>
      </div>
    </Field>
  );

  return (
    <div className="space-y-4 pt-3">
      {barcode && <p className="tnum text-sm text-muted">Barcode {barcode}, saved with this food</p>}
      <Field label="Name" htmlFor="custom-name">
        <Input id="custom-name" value={f.name} onChange={set("name")} />
      </Field>
      <Field label="Brand (optional)" htmlFor="custom-brand">
        <Input id="custom-brand" value={f.brand} onChange={set("brand")} />
      </Field>
      <div className="-mx-2.5 flex gap-1">
        <Button variant={basis === "100g" ? "selected" : "subtle"} onClick={() => setBasis("100g")}>
          Per 100 g
        </Button>
        <Button variant={basis === "serving" ? "selected" : "subtle"} onClick={() => setBasis("serving")}>
          Per serving
        </Button>
      </div>
      {basis === "serving" && (
        <div className="grid grid-cols-2 gap-5">
          <Field label="Serving" htmlFor="custom-servingDescription">
            <Input id="custom-servingDescription" placeholder="1 wrap" value={f.servingDescription} onChange={set("servingDescription")} />
          </Field>
          {num("servingGrams", "Weight (optional)", "g", false, weightError)}
        </div>
      )}
      {num("kcal", "Calories", "kcal", true)}
      <div className="grid grid-cols-3 gap-5">
        {num("protein", "Protein", "g")}
        {num("carbs", "Carbs", "g")}
        {num("fat", "Fat", "g")}
      </div>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 font-semibold [&::-webkit-details-marker]:hidden">
          Label nutrients (optional)
          <svg width="14" height="9" viewBox="0 0 14 9" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="group-open:rotate-180">
            <path d="M1 1l6 6 6-6" />
          </svg>
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-5">
          {num("fibre", "Fibre", "g")}
          {num("sugar", "Sugar", "g")}
          {num("satFat", "Sat fat", "g")}
          {num("salt", "Salt", "g")}
        </div>
      </details>
      <SheetAction>
        <Button className="w-full" disabled={!valid} onClick={next}>
          Next
        </Button>
      </SheetAction>
    </div>
  );
}
