import { useId, type ChangeEvent, type FormEvent } from "react";
import { FOOD_NAME_MAX, LIMITS, SERVING_NAME_MAX, type FoodChoice, type FoodInput, type Limit } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { SheetAction } from "@/components/ui/SheetAction";
import { numberIn, refusal } from "@/lib/number";

/** The boxes a label's figures go in. */
const FIGURES = ["kcal", "protein", "carbs", "fat", "fibre", "sugar", "satFat", "salt"] as const;
type Figure = (typeof FIGURES)[number];

export const EMPTY_DRAFT = {
  basis: "100g" as "100g" | "serving",
  name: "", brand: "", servingDescription: "", servingGrams: "",
  kcal: "", protein: "", fat: "", carbs: "", fibre: "", sugar: "", satFat: "", salt: "",
};
type Draft = typeof EMPTY_DRAFT;
type TextKey = Exclude<keyof Draft, "basis">;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A food as it would be typed in, to put its label right. */
export function draftOf(food: FoodChoice): Draft {
  // Beside the "100 g" of anything sold by weight.
  const serving = food.servings.find((s) => s.label !== "100 g");
  const from = food.per100g ?? serving ?? food.servings[0]!;
  const text = (n: number | null | undefined) => (n == null ? "" : String(r2(n)));
  return {
    basis: food.per100g ? "100g" : "serving",
    name: food.name,
    brand: food.brand ?? "",
    servingDescription: serving?.label ?? "",
    servingGrams: serving?.grams ? text(serving.grams) : "",
    kcal: text(from.kcal), protein: text(from.p), fat: text(from.f), carbs: text(from.c),
    fibre: text(from.fibre), sugar: text(from.sugar), satFat: text(from.satFat), salt: text(from.salt),
  };
}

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
  const box = (id: Figure | "servingGrams", label: string, unit: string, limit: Limit = LIMITS.foodValue) => ({
    id: `custom-${id}`, label, unit, limit, value: f[id], onChange: (value: string) => setDraft({ ...f, [id]: value }),
  });

  const read = (k: Figure) => numberIn(f[k], LIMITS.foodValue);
  const valid =
    f.name.trim() !== "" && read("kcal") !== null &&
    !FIGURES.some((k) => refusal(f[k], LIMITS.foodValue)) &&
    // A weight of 0 is no weight, as a blank one is.
    (basis === "100g" || !refusal(f.servingGrams, LIMITS.servingGrams));

  const form = useId();
  const next = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    // Blank macros are 0; blank label nutrients are unknown.
    const typed = {
      kcal: read("kcal")!, protein: read("protein") ?? 0, fat: read("fat") ?? 0, carbs: read("carbs") ?? 0,
      fibre: read("fibre"), sugar: read("sugar"), satFat: read("satFat"), salt: read("salt"),
    };
    const grams = numberIn(f.servingGrams, LIMITS.servingGrams);
    const per100 = basis === "100g" ? typed : null;
    // A packet put right keeps its serving: its figures follow from the ones per 100 g.
    const share = (n: number | null) => (n === null || grams === null ? null : r2((n * grams) / 100));
    const each = !per100
      ? typed
      : grams === null
        ? null
        : {
            kcal: share(typed.kcal), protein: share(typed.protein), fat: share(typed.fat), carbs: share(typed.carbs),
            fibre: share(typed.fibre), sugar: share(typed.sugar), satFat: share(typed.satFat), salt: share(typed.salt),
          };
    onNext({
      source: "manual",
      external_id: null,
      name: f.name.trim(),
      brand: f.brand.trim() || null,
      barcode,
      serving_description: each && (f.servingDescription.trim() || "1 serving"),
      serving_grams: each && grams,
      kcal_per_serving: each?.kcal ?? null,
      protein_per_serving: each?.protein ?? null,
      fat_per_serving: each?.fat ?? null,
      carbs_per_serving: each?.carbs ?? null,
      kcal_per_100g: per100?.kcal ?? null,
      protein_per_100g: per100?.protein ?? null,
      fat_per_100g: per100?.fat ?? null,
      carbs_per_100g: per100?.carbs ?? null,
      fibre_per_100g: per100?.fibre ?? null,
      sugar_per_100g: per100?.sugar ?? null,
      sat_fat_per_100g: per100?.satFat ?? null,
      salt_per_100g: per100?.salt ?? null,
      fibre_per_serving: each?.fibre ?? null,
      sugar_per_serving: each?.sugar ?? null,
      sat_fat_per_serving: each?.satFat ?? null,
      salt_per_serving: each?.salt ?? null,
    });
  };

  return (
    <form id={form} onSubmit={next} className="space-y-4 pt-3 lg:space-y-3">
      {barcode && <p className="tnum text-sm text-muted">Barcode {barcode}, saved with this food</p>}
      <div className="space-y-4 short:grid short:grid-cols-2 short:gap-5 short:space-y-0">
        <Field label="Name" htmlFor="custom-name">
          <Input id="custom-name" maxLength={FOOD_NAME_MAX} value={f.name} onChange={set("name")} />
        </Field>
        <Field label="Brand (optional)" htmlFor="custom-brand">
          <Input id="custom-brand" maxLength={FOOD_NAME_MAX} value={f.brand} onChange={set("brand")} />
        </Field>
      </div>
      <div className="-mx-2.5 flex gap-1">
        <Button variant={basis === "100g" ? "selected" : "subtle"} aria-pressed={basis === "100g"} onClick={() => setBasis("100g")}>
          Per 100 g
        </Button>
        <Button variant={basis === "serving" ? "selected" : "subtle"} aria-pressed={basis === "serving"} onClick={() => setBasis("serving")}>
          Per serving
        </Button>
      </div>
      {basis === "serving" && (
        <div className="grid grid-cols-2 gap-5">
          <Field label="Serving" htmlFor="custom-servingDescription">
            <Input id="custom-servingDescription" maxLength={SERVING_NAME_MAX} placeholder="1 wrap" value={f.servingDescription} onChange={set("servingDescription")} />
          </Field>
          <NumberField {...box("servingGrams", "Weight (optional)", "g", LIMITS.servingGrams)} name="Weight (g, optional)" className="pr-6" />
        </div>
      )}
      <NumberField {...box("kcal", "Calories", "kcal")} className="figure h-[72px] pr-12 text-[56px] font-light short:h-[52px] short:text-[40px]" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(5rem,1fr))] gap-5">
        <NumberField {...box("protein", "Protein", "g")} className="pr-6" />
        <NumberField {...box("carbs", "Carbs", "g")} className="pr-6" />
        <NumberField {...box("fat", "Fat", "g")} className="pr-6" />
      </div>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 font-semibold [&::-webkit-details-marker]:hidden">
          Label nutrients (optional)
          <svg width="14" height="9" viewBox="0 0 14 9" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="group-open:rotate-180">
            <path d="M1 1l6 6 6-6" />
          </svg>
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-5">
          <NumberField {...box("fibre", "Fibre", "g")} className="pr-6" />
          <NumberField {...box("sugar", "Sugar", "g")} className="pr-6" />
          <NumberField {...box("satFat", "Sat fat", "g")} className="pr-6" />
          <NumberField {...box("salt", "Salt", "g")} className="pr-6" />
        </div>
      </details>
      {/* Not pinned: in a laptop's column it lay over the very boxes it waits for. */}
      <SheetAction>
        <Button type="submit" form={form} className="w-full" disabled={!valid}>
          Next
        </Button>
      </SheetAction>
    </form>
  );
}
