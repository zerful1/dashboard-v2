import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { latestActiveTarget } from "@dashboard/shared";
import type { ActivityLevel, GoalMode, NutritionTarget, Profile, Sex, TdeeHint } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { SheetAction } from "@/components/ui/SheetAction";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { FormError } from "@/components/ui/FormError";
import { cn } from "@/lib/cn";
import { api, ApiError } from "@/lib/api";
import { profileQuery } from "@/lib/profileQuery";
import { parseDecimal } from "@/lib/number";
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

const int = (raw: string) => {
  const n = parseDecimal(raw);
  return n !== null && Number.isInteger(n) ? n : null;
};

/** The estimate the hint shows: the user's own data first, then the formula. */
const maintenanceOf = (hint: TdeeHint | undefined) => hint?.adaptive?.kcal ?? hint?.formula?.kcal ?? null;

/** A cut at or above maintenance, or a bulk at or below it. Said, never blocked: the estimate can be the wrong one. */
function goalMismatch(goal: GoalMode, kcal: number | null, maintenance: number | null): string | null {
  if (kcal === null || kcal <= 0 || maintenance === null) return null;
  const off = (goal === "cut" && kcal >= maintenance) || (goal === "bulk" && kcal <= maintenance);
  if (!off) return null;
  const name = goal === "cut" ? "Cut" : "Bulk";
  return `${name} is set to ${kcal.toLocaleString()} kcal, but maintenance is about ${maintenance.toLocaleString()} kcal.`;
}

export function TargetsSheet({
  open,
  onClose,
  today,
  targets,
  addTarget,
}: {
  open: boolean;
  onClose: () => void;
  today: string;
  targets: NutritionTarget[];
  addTarget: ReturnType<typeof useTargets>["addTarget"];
}) {
  const hint = useTdeeHint(today, open);
  const [goal, setGoal] = useState<GoalMode>("cut");
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  const [fat, setFat] = useState("");
  const [carbs, setCarbs] = useState("");

  // Keyed on the latest target's identity, not the array: a fresh [] each render wiped what had been typed.
  const latestId = latestActiveTarget(targets, today)?.id ?? null;
  useEffect(() => {
    if (!open) return;
    const t = latestActiveTarget(targets, today);
    setGoal(t?.goal_mode ?? "cut");
    setKcal(t ? String(t.calories) : "");
    setProtein(t ? String(t.protein_g) : "");
    setFat(t ? String(t.fat_g) : "");
    setCarbs(t ? String(t.carbs_g) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on latestId, as above
  }, [open, latestId, today]);

  const values = { calories: int(kcal), protein_g: int(protein), fat_g: int(fat), carbs_g: int(carbs) };
  const valid =
    values.calories !== null && values.calories > 0 &&
    [values.protein_g, values.fat_g, values.carbs_g].every((v) => v !== null && v >= 0);
  const fromMacros = 4 * (values.protein_g ?? 0) + 4 * (values.carbs_g ?? 0) + 9 * (values.fat_g ?? 0);
  // Whole numbers, so exactly 10% away is not "more than". Judged once every box is filled, not while typing.
  const macrosOff = valid && Math.abs(fromMacros - values.calories!) * 10 > values.calories!;
  const mismatch = goalMismatch(goal, values.calories, maintenanceOf(hint.data));

  return (
    <Sheet open={open} onClose={onClose} title="Targets">
      <div className="space-y-4">
        <HintCard hint={hint.data} />

        <div role="group" aria-label="Goal" className="-mx-2.5 flex flex-wrap">
          {GOALS.map((g) => (
            <Button key={g.id} variant={goal === g.id ? "selected" : "subtle"} aria-pressed={goal === g.id} onClick={() => setGoal(g.id)}>
              {g.label}
            </Button>
          ))}
        </div>
        {mismatch && <p className="tnum text-caution">{mismatch}</p>}
        <Amount id="t-kcal" label="Calories" unit="kcal" value={kcal} onChange={setKcal} big />
        <div className="grid grid-cols-3 gap-4">
          <Amount id="t-protein" label="Protein" unit="g" value={protein} onChange={setProtein} />
          <Amount id="t-carbs" label="Carbs" unit="g" value={carbs} onChange={setCarbs} />
          <Amount id="t-fat" label="Fat" unit="g" value={fat} onChange={setFat} />
        </div>
        <p className={cn("tnum", macrosOff ? "text-caution" : "text-muted")}>
          Macros add up to {fromMacros.toLocaleString()} kcal
        </p>
        <SheetAction>
          <Button
            disabled={!valid}
            onClick={() => {
              if (!valid) return;
              addTarget.mutate({
                effective_from: today,
                goal_mode: goal,
                calories: values.calories!,
                protein_g: values.protein_g!,
                fat_g: values.fat_g!,
                carbs_g: values.carbs_g!,
              });
              onClose();
            }}
          >
            Save targets
          </Button>
        </SheetAction>

        <BodyDetails />
      </div>
    </Sheet>
  );
}

/** A number to write on, its unit beside it and in its spoken name. */
function Amount({ id, label, unit, value, onChange, big = false }: {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  big?: boolean;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="lbl block">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          aria-label={`${label} (${unit})`}
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn("figure", big ? "h-[104px] pr-14 text-[112px] font-[250] tracking-[-0.045em]" : "h-14 pr-4 text-[40px] font-light")}
        />
        <span aria-hidden="true" className={cn("absolute right-0 text-muted", big ? "bottom-3 text-xl" : "bottom-2")}>
          {unit}
        </span>
      </div>
    </div>
  );
}

/** Past 14 logged days with no adaptive figure, the band hid it (or weigh-ins are too few). */
const NOT_BELIEVABLE =
  "Your logged days don't give a believable estimate yet: log whole days, and weigh in at least once a week.";

/** What the estimate leaves out, or nothing. */
const leftOut = (n: number) =>
  n === 0 ? "" : ` ${n === 1 ? "1 day with under half your usual calories is" : `${n} days with under half your usual calories are`} left out.`;

function HintCard({ hint }: { hint: TdeeHint | undefined }) {
  let headline: string | null = null;
  let detail: string;
  // Say why an estimate is hidden rather than promising "after 14 logged days" to someone already past 14.
  const pastFourteen = hint !== undefined && hint.days_logged >= 14;
  if (!hint) {
    detail = "Estimating…";
  } else if (hint.adaptive) {
    headline = `≈ ${hint.adaptive.kcal.toLocaleString()} kcal maintenance`;
    detail = `From your last ${hint.adaptive.days_logged} logged days and ${hint.adaptive.weigh_ins} weigh-ins.`;
  } else if (hint.formula) {
    headline = `≈ ${hint.formula.kcal.toLocaleString()} kcal maintenance`;
    detail =
      `Estimated from your height, age (${hint.formula.age}), sex and activity at ${hint.formula.weight_kg.toFixed(1)} kg. ` +
      (pastFourteen
        ? NOT_BELIEVABLE
        : `After 14 logged days this uses your own numbers instead (${hint.days_logged} so far).`);
  } else {
    detail = pastFourteen
      ? `${NOT_BELIEVABLE} Or add your body details below.`
      : `Add your body details below for an estimate, or log food for 14 days (${hint.days_logged} so far).`;
  }
  return (
    <div>
      {headline && <p className="tnum font-semibold">{headline}</p>}
      <p className="text-muted">
        <span>{detail + leftOut(hint?.short_days ?? 0)}</span> <span>An estimate, not medical advice.</span>
      </p>
    </div>
  );
}

function BodyDetails() {
  const qc = useQueryClient();
  const profile = useQuery(profileQuery);
  const [height, setHeight] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [sex, setSex] = useState<Sex | null>(null);
  const [activity, setActivity] = useState<ActivityLevel | "">("");

  useEffect(() => {
    const p = profile.data;
    if (!p) return;
    setHeight(p.height_cm?.toString() ?? "");
    setBirthYear(p.birth_year?.toString() ?? "");
    setSex(p.sex);
    setActivity(p.activity_level ?? "");
  }, [profile.data]);

  const save = useMutation({
    mutationFn: (patch: Partial<Pick<Profile, "height_cm" | "birth_year" | "sex" | "activity_level">>) =>
      api<Profile>("/api/profile", { method: "PATCH", body: JSON.stringify(patch) }),
    // The form shows its own failure, beside the fields.
    meta: { errorToast: false },
    onSuccess: (updated) => {
      qc.setQueryData(["profile"], updated);
      void qc.invalidateQueries({ queryKey: ["tdeeHint"] });
    },
  });

  const h = parseDecimal(height);
  const y = int(birthYear);
  // A typed value that can't be saved says so rather than being dropped; a blank field clears its detail.
  const heightError =
    height.trim() !== "" && (h === null || h < 100 || h > 250) ? "Enter a height between 100 and 250 cm" : undefined;
  const yearError =
    birthYear.trim() !== "" && (y === null || y < 1900 || y > 2100) ? "Enter a year between 1900 and 2100" : undefined;
  const patch = {
    height_cm: height.trim() === "" ? null : h,
    birth_year: birthYear.trim() === "" ? null : y,
    sex,
    activity_level: activity || null,
  };

  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-bold [&::-webkit-details-marker]:hidden">
        Body details (for the estimate)
        <svg aria-hidden="true" width="14" height="9" viewBox="0 0 14 9" fill="none" stroke="currentColor" strokeWidth="1.7" className="group-open:rotate-180">
          <path d="M1 1l6 6 6-6" />
        </svg>
      </summary>
      <div className="mt-3 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Height (cm)" htmlFor="b-height" error={heightError}>
            <Input id="b-height" inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} />
          </Field>
          <Field label="Birth year" htmlFor="b-year" error={yearError}>
            <Input id="b-year" inputMode="numeric" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} />
          </Field>
        </div>
        <div role="group" aria-label="Sex" className="-mx-2.5 flex">
          {(["male", "female"] as const).map((s) => (
            <Button key={s} variant={sex === s ? "selected" : "subtle"} aria-pressed={sex === s} onClick={() => setSex(sex === s ? null : s)}>
              {s === "male" ? "Male" : "Female"}
            </Button>
          ))}
        </div>
        <Field label="Activity" htmlFor="b-activity">
          <select
            id="b-activity"
            value={activity}
            onChange={(e) => setActivity(e.target.value as ActivityLevel)}
            className="min-h-12 w-full border-b border-dim bg-bg font-medium text-text focus:border-accent"
          >
            <option value="">Choose…</option>
            {ACTIVITY.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </Field>
        <Button
          variant="ghost"
          // Not before the profile has loaded: the save sends all four details, and blanks would clear unseen ones.
          disabled={!profile.data || !!heightError || !!yearError}
          loading={save.isPending}
          onClick={() => save.mutate(patch)}
        >
          Save details
        </Button>
        {save.isError && (
          <FormError>{save.error instanceof ApiError ? save.error.message : "Couldn't save your details."}</FormError>
        )}
      </div>
    </details>
  );
}
