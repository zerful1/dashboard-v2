import { useEffect, useId, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { latestActiveTarget, LIMITS, TDEE_MIN_DAYS, type Limit } from "@dashboard/shared";
import type { ActivityLevel, GoalMode, NutritionTarget, Profile, Sex, TdeeHint } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { SheetAction } from "@/components/ui/SheetAction";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { FormError } from "@/components/ui/FormError";
import { Problem } from "@/components/ui/Problem";
import { cn } from "@/lib/cn";
import { writeFailureMessage } from "@/lib/queryClient";
import { kg1, listed, n0, numberIn, refusal } from "@/lib/number";
import { useFormFailure } from "@/hooks/useFormFailure";
import { useProfile } from "@/hooks/useProfile";
import { useTdeeHint } from "@/hooks/useTdeeHint";
import type { useTargets } from "@/hooks/useTargets";

const GOALS: { id: GoalMode; label: string }[] = [
  { id: "cut", label: "Cut" },
  { id: "maintain", label: "Maintain" },
  { id: "bulk", label: "Bulk" },
];
const ACTIVITY: { id: ActivityLevel; label: string }[] = [
  { id: "sedentary", label: "Sedentary - desk job, little exercise" },
  { id: "light", label: "Light - 1 to 3 sessions a week" },
  { id: "moderate", label: "Moderate - 3 to 5 sessions a week" },
  { id: "very", label: "Very active - 6 or 7 sessions a week" },
  { id: "extra", label: "Extra - physical job plus training" },
];

/** The form's boxes, as typed. */
type Draft = { goal: GoalMode; kcal: string; protein: string; fat: string; carbs: string };

const draftOf = (t: NutritionTarget | null): Draft =>
  t
    ? { goal: t.goal_mode, kcal: String(t.calories), protein: String(t.protein_g), fat: String(t.fat_g), carbs: String(t.carbs_g) }
    : { goal: "cut", kcal: "", protein: "", fat: "", carbs: "" };

const MACRO = { className: "figure h-14 pr-4 text-[40px] font-light", unitClassName: "bottom-2" };

/** The estimate the hint shows: the user's own data first, then the formula. */
const maintenanceOf = (hint: TdeeHint | undefined) => hint?.adaptive?.kcal ?? hint?.formula?.kcal ?? null;

/** A cut at or above maintenance, or a bulk at or below it. Said, never blocked: the estimate can be the wrong one. */
function goalMismatch(goal: GoalMode, kcal: number | null, maintenance: number | null): string | null {
  if (kcal === null || kcal <= 0 || maintenance === null) return null;
  const off = (goal === "cut" && kcal >= maintenance) || (goal === "bulk" && kcal <= maintenance);
  if (!off) return null;
  const name = goal === "cut" ? "Cut" : "Bulk";
  return `${name} is set to ${n0(kcal)} kcal, but maintenance is about ${n0(maintenance)} kcal.`;
}

export function TargetsSheet({
  open,
  onClose,
  today,
  targets,
  addTarget,
  onRetry,
}: {
  open: boolean;
  onClose: () => void;
  today: string;
  targets: NutritionTarget[];
  addTarget: ReturnType<typeof useTargets>["addTarget"];
  /** Set when the targets couldn't be loaded: empty boxes would say there are none. */
  onRetry?: () => void;
}) {
  const hint = useTdeeHint(today, open);
  const form = useId();
  // The target now, until something is typed. That then stays until the sheet is next opened, whatever the
  // targets do: our own save changes them too, there and back again if it fails.
  const [typed, setTyped] = useState<Draft | null>(null);
  useEffect(() => {
    if (open) setTyped(null);
  }, [open]);
  const draft = typed ?? draftOf(latestActiveTarget(targets, today));
  const change = (patch: Partial<Draft>) => setTyped({ ...draft, ...patch });
  const { goal, kcal, protein, fat, carbs } = draft;

  const values = {
    calories: numberIn(kcal, LIMITS.targetKcal),
    protein_g: numberIn(protein, LIMITS.targetProtein),
    fat_g: numberIn(fat, LIMITS.targetFat),
    carbs_g: numberIn(carbs, LIMITS.targetCarbs),
  };
  const valid = Object.values(values).every((v) => v !== null);
  // The macros are asked for, where Custom food's are not, so an empty one is named once the calories are in.
  const missing = kcal.trim() ? [["protein", protein], ["carbs", carbs], ["fat", fat]].filter(([, v]) => !v!.trim()).map(([name]) => name!) : [];
  const fromMacros = 4 * (values.protein_g ?? 0) + 4 * (values.carbs_g ?? 0) + 9 * (values.fat_g ?? 0);
  // Whole numbers, so exactly 10% away is not "more than". Judged once every box is filled, not while typing.
  const macrosOff = valid && Math.abs(fromMacros - values.calories!) * 10 > values.calories!;
  const mismatch = goalMismatch(goal, values.calories, maintenanceOf(hint.data));

  if (onRetry) {
    return (
      <Sheet open={open} onClose={onClose} title="Targets">
        <Problem onRetry={onRetry}>Couldn&apos;t load your targets</Problem>
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onClose={onClose} title="Targets">
      <form
        id={form}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || addTarget.isPending) return;
          addTarget.mutate(
            {
              effective_from: today,
              goal_mode: goal,
              calories: values.calories!,
              protein_g: values.protein_g!,
              fat_g: values.fat_g!,
              carbs_g: values.carbs_g!,
            },
            // Only once saved: a failure leaves the sheet as it was, to try again.
            { onSuccess: onClose },
          );
        }}
      >
        <HintCard hint={hint.data} failed={hint.isError} />

        <div role="group" aria-label="Goal" className="-mx-2.5 flex flex-wrap">
          {GOALS.map((g) => (
            <Button key={g.id} variant={goal === g.id ? "selected" : "subtle"} aria-pressed={goal === g.id} onClick={() => change({ goal: g.id })}>
              {g.label}
            </Button>
          ))}
        </div>
        {mismatch && <p className="tnum text-caution">{mismatch}</p>}
        <NumberField id="t-kcal" label="Calories" unit="kcal" value={kcal} onChange={(v) => change({ kcal: v })} limit={LIMITS.targetKcal}
          className="figure h-[104px] pr-14 text-[112px] font-[250] tracking-[-0.045em]" unitClassName="text-xl" />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(5rem,1fr))] gap-4">
          <NumberField id="t-protein" label="Protein" unit="g" value={protein} onChange={(v) => change({ protein: v })} limit={LIMITS.targetProtein} {...MACRO} />
          <NumberField id="t-carbs" label="Carbs" unit="g" value={carbs} onChange={(v) => change({ carbs: v })} limit={LIMITS.targetCarbs} {...MACRO} />
          <NumberField id="t-fat" label="Fat" unit="g" value={fat} onChange={(v) => change({ fat: v })} limit={LIMITS.targetFat} {...MACRO} />
        </div>
        <p className={cn("tnum", macrosOff ? "text-caution" : "text-muted")}>
          {missing.length > 0 ? `Fill in ${listed(missing)} to save` : `Macros add up to ${n0(fromMacros)} kcal`}
        </p>
        <SheetAction>
          <Button type="submit" form={form} disabled={!valid} loading={addTarget.isPending}>
            Save targets
          </Button>
        </SheetAction>
      </form>
      <BodyDetails />
    </Sheet>
  );
}

/** Past TDEE_MIN_DAYS with no adaptive figure, the band hid it (or weigh-ins are too few). */
const NOT_BELIEVABLE =
  "Your logged days don't give a believable estimate yet: log whole days, and weigh in at least once a week.";

/** What the estimate leaves out, or nothing. */
const leftOut = (n: number) =>
  n === 0 ? "" : ` ${n === 1 ? "1\u00a0day with under half your usual calories is" : `${n}\u00a0days with under half your usual calories are`} left out.`;

function HintCard({ hint, failed }: { hint: TdeeHint | undefined; failed: boolean }) {
  let headline: string | null = null;
  let detail: ReactNode;
  // Say why an estimate is hidden rather than promising "after 14 logged days" to someone already past them.
  const enough = hint !== undefined && hint.days_logged >= TDEE_MIN_DAYS;
  if (!hint) {
    if (failed) return <p className="text-muted">Couldn&apos;t load your maintenance estimate</p>;
    detail = "Estimating…";
  } else if (hint.adaptive) {
    headline = `≈ ${n0(hint.adaptive.kcal)} kcal maintenance`;
    detail = (
      <>
        From your last {hint.adaptive.days_logged} logged days and <span className="whitespace-nowrap">{hint.adaptive.weigh_ins} weigh-ins</span>.
      </>
    );
  } else if (hint.formula) {
    headline = `≈ ${n0(hint.formula.kcal)} kcal maintenance`;
    detail =
      `Estimated from your height, age (${hint.formula.age}), sex and activity at ${kg1(hint.formula.weight_kg)} kg. ` +
      (enough
        ? NOT_BELIEVABLE
        : `After ${TDEE_MIN_DAYS} logged days this uses your own numbers instead (${hint.days_logged} so far).`);
  } else {
    detail = enough
      ? `${NOT_BELIEVABLE} Or add your body details below.`
      : `Add your body details below for an estimate, or log food for ${TDEE_MIN_DAYS} days (${hint.days_logged} so far).`;
  }
  return (
    <div>
      {headline && <p className="tnum font-semibold">{headline}</p>}
      <p className="text-muted">
        <span>
          {detail}
          {leftOut(hint?.short_days ?? 0)}
        </span> <span>An estimate, not medical advice.</span>
      </p>
    </div>
  );
}

type Details = { height: string; birthYear: string; sex: Sex | null; activity: ActivityLevel | "" };

const detailsOf = (p: Profile | undefined): Details => ({
  height: p?.height_cm?.toString() ?? "",
  birthYear: p?.birth_year?.toString() ?? "",
  sex: p?.sex ?? null,
  activity: p?.activity_level ?? "",
});

function BodyDetails() {
  const qc = useQueryClient();
  const { query: profile, save: saveProfile } = useProfile();
  // Only what has been changed lies over the saved details, so a refresh behind the sheet can't undo it.
  const [typed, setTyped] = useState<Partial<Details>>({});
  const { height, birthYear, sex, activity } = { ...detailsOf(profile.data), ...typed };
  const change = (patch: Partial<Details>) => setTyped((t) => ({ ...t, ...patch }));
  /** The box being typed in. "19" may be the start of a year, so it isn't called wrong until the box is left, or Enter pressed. */
  const [typing, setTyping] = useState<"height" | "birthYear" | null>(null);
  const wrong = (box: "height" | "birthYear", text: string, limit: Limit) => refusal(text, limit) !== undefined && (typing !== box || text.trim().length >= String(limit.min).length);

  const save = useMutation({
    mutationFn: saveProfile,
    // The form shows its own failure, beside the fields.
    meta: useFormFailure(),
    onSuccess: () => {
      // The sheet stays open, and only the estimate at its top would show it.
      toast.success("Saved");
      void qc.invalidateQueries({ queryKey: ["tdeeHint"] });
    },
  });

  // A typed value that can't be saved says so rather than being dropped; a blank field clears its detail.
  const heightError = wrong("height", height, LIMITS.heightCm) ? "Enter a height between 100 and 250 cm" : undefined;
  const yearError = wrong("birthYear", birthYear, LIMITS.birthYear) ? "Enter a year between 1900 and 2100" : undefined;
  const patch = {
    height_cm: numberIn(height, LIMITS.heightCm),
    birth_year: numberIn(birthYear, LIMITS.birthYear),
    sex,
    activity_level: activity || null,
  };

  return (
    <details className="group mt-4">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-bold [&::-webkit-details-marker]:hidden">
        Body details (for the estimate)
        <svg aria-hidden="true" width="14" height="9" viewBox="0 0 14 9" fill="none" stroke="currentColor" strokeWidth="1.7" className="group-open:rotate-180">
          <path d="M1 1l6 6 6-6" />
        </svg>
      </summary>
      <form
        className="mt-3 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (refusal(height, LIMITS.heightCm) || refusal(birthYear, LIMITS.birthYear)) return setTyping(null);
          save.mutate(patch);
        }}
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="Height (cm)" htmlFor="b-height" error={heightError}>
            <Input
              id="b-height"
              inputMode="decimal"
              value={height}
              onChange={(e) => {
                setTyping("height");
                change({ height: e.target.value });
              }}
              onBlur={() => setTyping(null)}
            />
          </Field>
          <Field label="Birth year" htmlFor="b-year" error={yearError}>
            <Input
              id="b-year"
              inputMode="numeric"
              value={birthYear}
              onChange={(e) => {
                setTyping("birthYear");
                change({ birthYear: e.target.value });
              }}
              onBlur={() => setTyping(null)}
            />
          </Field>
        </div>
        <div role="group" aria-label="Sex" className="-mx-2.5 flex">
          {(["male", "female"] as const).map((s) => (
            <Button key={s} variant={sex === s ? "selected" : "subtle"} aria-pressed={sex === s} onClick={() => change({ sex: sex === s ? null : s })}>
              {s === "male" ? "Male" : "Female"}
            </Button>
          ))}
        </div>
        <Field label="Activity" htmlFor="b-activity">
          <Select
            id="b-activity"
            value={activity}
            onChange={(e) => change({ activity: e.target.value as ActivityLevel })}
            className="border-b border-dim font-medium focus:border-accent"
          >
            <option value="">Choose…</option>
            {ACTIVITY.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
        <Button
          type="submit"
          variant="ghost"
          // Not before the profile has loaded: the save sends all four details, and blanks would clear unseen ones.
          disabled={!profile.data || !!heightError || !!yearError}
          loading={save.isPending}
        >
          Save details
        </Button>
        {save.isError && (
          <FormError>{writeFailureMessage(save.error)}</FormError>
        )}
      </form>
    </details>
  );
}
