import { useState } from "react";
import { X } from "lucide-react";
import { EXERCISE_NAME_MAX, LIMITS, MAX_LIFT_GOALS, type Goal } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { Refused, refusedBy } from "@/components/ui/Refused";
import { useGoals } from "@/hooks/useGoals";
import { useOneTap } from "@/hooks/useOneTap";
import { canonicalName, suggestNames } from "@/lib/exerciseNames";
import { numberIn, refusal } from "@/lib/number";

/** The unit after a field's line; the field's own name says it already. */
const Unit = () => (
  <span aria-hidden className="-ml-3 pb-2 text-muted">
    kg
  </span>
);

/** Setting and changing goals; stays open across several changes until closed. */
export function GoalsSheet({ open, onClose, historyNames }: { open: boolean; onClose: () => void; historyNames: string[] }) {
  const g = useGoals();
  const [weight, setWeight] = useState("");
  const [lift, setLift] = useState("");
  const [liftKg, setLiftKg] = useState("");
  // One for every goal here: removing one brings the next under the finger.
  const oneTap = useOneTap();
  const remove = (goal: Goal) => oneTap() && g.remove.mutate(goal);

  const weightGoal = g.goals.find((x) => x.kind === "weight");
  const lifts = g.goals.filter((x) => x.kind === "lift");
  const weightValue = numberIn(weight, LIMITS.goalKg);
  const liftValue = numberIn(liftKg, LIMITS.goalKg);
  const weightWhy = refusal(weight, LIMITS.goalKg, "kg");
  const liftWhy = refusal(liftKg, LIMITS.goalKg, "kg");
  const suggestions = suggestNames(historyNames, lift, lifts.map((x) => x.exercise_name ?? ""));

  return (
    <Sheet open={open} onClose={onClose} title="Goals">
      <div className="space-y-8">
        <div className="space-y-2">
          {/* Said in words: a placeholder is too faint to carry the current target. */}
          {weightGoal && <p className="text-muted">Target now {weightGoal.target_kg} kg</p>}
          <form
            className="flex flex-wrap items-end gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (weightValue !== null) g.setWeight.mutate(weightValue, { onSuccess: () => setWeight("") });
            }}
          >
            <div className="min-w-28 flex-1">
              <Field label="Target weight" htmlFor="goal-weight">
                <Input
                  id="goal-weight"
                  aria-label="Target weight (kg)"
                  inputMode="decimal"
                  value={weight}
                  placeholder={weightGoal ? String(weightGoal.target_kg) : "0.0"}
                  onChange={(e) => setWeight(e.target.value)}
                  {...refusedBy("goal-weight-why", weightWhy)}
                  className="figure h-14 text-[40px] font-light"
                />
              </Field>
            </div>
            <Unit />
            <Button type="submit" variant="ghost" disabled={weightValue === null || g.setWeight.isPending}>
              Save
            </Button>
            {weightGoal && (
              <Button variant="subtle" className="px-0 underline decoration-dim underline-offset-[6px]" disabled={g.remove.isPending} onClick={() => remove(weightGoal)}>
                Clear
              </Button>
            )}
          </form>
          {/* Under the whole row: under its box alone it would lift the buttons off the line. */}
          <Refused id="goal-weight-why">{weightWhy}</Refused>
        </div>

        <div>
          <h3 className="place mb-2 text-[1.1875rem]">Lifts</h3>
          {lifts.map((x) => (
            <div key={x.id} className="grid min-h-[52px] grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-3 border-t border-raised">
              <span className="[overflow-wrap:anywhere]">{x.exercise_name}</span>
              <span className="figure text-2xl">
                <span className="sr-only">target </span>
                {x.target_kg} kg
              </span>
              <button type="button" aria-label={`Remove ${x.exercise_name} goal`} disabled={g.remove.isPending} onClick={() => remove(x)} className="grid h-11 w-11 place-items-center text-muted hover:text-text">
                <X size={16} />
              </button>
            </div>
          ))}
          {lifts.length >= MAX_LIFT_GOALS ? (
            <p className="mt-3 text-muted">
              {MAX_LIFT_GOALS} of {MAX_LIFT_GOALS} lift goals
            </p>
          ) : (
            <div className="mt-3">
              <form
                className="flex flex-wrap items-end gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (liftValue === null) return;
                  g.addLift.mutate(
                    { exercise_name: canonicalName(historyNames, lift.trim()), target_kg: liftValue },
                    {
                      onSuccess: () => {
                        setLift("");
                        setLiftKg("");
                      },
                    },
                  );
                }}
              >
                <div className="min-w-24 flex-1">
                  <Field label="Lift" htmlFor="goal-lift">
                    <Input id="goal-lift" value={lift} maxLength={EXERCISE_NAME_MAX} placeholder="Lat Pulldown" onChange={(e) => setLift(e.target.value)} className="h-14" />
                  </Field>
                </div>
                <div className="w-19 shrink-0">
                  <Field label="Target" htmlFor="goal-lift-kg">
                    <Input id="goal-lift-kg" aria-label="Target (kg)" inputMode="decimal" value={liftKg} onChange={(e) => setLiftKg(e.target.value)} {...refusedBy("goal-lift-kg-why", liftWhy)} className="figure h-14 text-[32px] font-light" />
                  </Field>
                </div>
                <Unit />
                <Button type="submit" variant="ghost" disabled={!lift.trim() || liftValue === null || g.addLift.isPending}>
                  Add
                </Button>
              </form>
              <Refused id="goal-lift-kg-why">{liftWhy}</Refused>
              {suggestions.length > 0 && (
                <ul aria-label="Suggestions" className="mt-2 border-l border-dim pl-3.5">
                  {suggestions.map((n) => (
                    <li key={n}>
                      <button type="button" onClick={() => setLift(n)} className="min-h-11 w-full text-left text-muted hover:text-text">
                        {n}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
