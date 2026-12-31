import { useState } from "react";
import { useOpenParam } from "@/hooks/useOpenParam";
import { goalProgress, type Goal, type Projection } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { useGoals, useProjections } from "@/hooks/useGoals";
import { projectionText } from "./projectionText";
import { GoalsSheet } from "./GoalsSheet";

/** Start to target: white as far as you have come, dashes ahead. */
function Road({ percent }: { percent: number }) {
  return (
    <div aria-hidden className="relative mt-2 h-[30px]">
      <span className="absolute inset-x-0 top-3.5 h-[1.5px] bg-[repeating-linear-gradient(90deg,var(--color-muted)_0_5px,transparent_5px_10px)]" />
      <span className="absolute top-[7px] right-0 h-[15px] w-[15px] rounded-full border-[1.5px] border-muted bg-bg" />
      <span data-part="progress" className="absolute top-[13px] left-0 h-[3px] bg-accent" style={{ width: `${percent}%` }} />
      <span className="absolute top-[7px] h-[15px] w-[15px] rounded-full bg-accent" style={{ left: `calc((100% - 15px) * ${percent / 100})` }} />
    </div>
  );
}

function GoalRow({ goal, projection, failed, today }: { goal: Goal; projection?: Projection; failed: boolean; today: string }) {
  const name = goal.kind === "weight" ? "Weight" : goal.exercise_name;
  const said = projection ? projectionText(projection, goal.kind, today) : null;
  const progress = projection ? goalProgress(goal, projection) : null;
  // Rounded down, so nearly there never reads as there.
  const percent = progress === null ? null : Math.floor(progress * 100);
  return (
    <div className="py-4">
      <div className="flex items-end justify-between gap-3 large-text:flex-wrap">
        <div className="min-w-0 leading-snug [overflow-wrap:anywhere] large-text:w-full">
          <p className="font-bold">{name}</p>
          {/* A rate only comes with a date, so it is on the way: green. */}
          {said?.rate && <p className="tnum text-good">{said.rate}</p>}
          {/* Dots while it is on the way; nothing once it has failed, which is said above. */}
          {!said?.rate && (said || !failed) && <p className="tnum text-muted">{said ? said.text : "…"}</p>}
        </div>
        <div className="shrink-0 text-right large-text:ml-auto large-text:max-w-full">
          <p className="figure text-[42px]">
            <span className="sr-only">target </span>
            {goal.target_kg} kg
          </p>
          {said?.rate && <p className="tnum mt-2 text-muted">{said.text}</p>}
        </div>
      </div>
      {percent !== null && (
        <>
          <Road percent={percent} />
          <p className="sr-only">{`${percent}% of the way from ${goal.start_kg} kg to ${goal.target_kg} kg`}</p>
        </>
      )}
    </div>
  );
}

/** Each goal with when it is reached; the forms live behind Change. */
export function GoalsSection({ today, historyNames }: { today: string; historyNames: string[] }) {
  const g = useGoals();
  const projections = useProjections(today);
  const [open, setOpen] = useState(false);
  useOpenParam("goals", () => setOpen(true));
  const byGoal = new Map((projections.data ?? []).map((p) => [p.goalId, p]));
  const weightGoal = g.goals.find((x) => x.kind === "weight");
  const lifts = g.goals.filter((x) => x.kind === "lift");
  // The projections come with the goals, as they make each one taller.
  const waiting = !g.hasData || (g.goals.length > 0 && projections.isPending);
  const projectionsFailed = projections.isError && !projections.data;

  return (
    <section>
      {/* As high as its button from the start, or the title would drop when that comes. */}
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="place text-[1.1875rem]">Goals</h2>
        {g.hasData && (
          <Button variant="subtle" className="justify-end px-0 underline decoration-dim underline-offset-[6px]" onClick={() => setOpen(true)}>
            {g.goals.length ? "Change" : "Set goals"}
          </Button>
        )}
      </div>
      {waiting ? (
        <div className="mt-2">
          {g.isError && !g.hasData ? <Problem onRetry={() => void g.refetch()}>Couldn&apos;t load goals</Problem> : <Spinner label="Loading goals" />}
        </div>
      ) : (
        <div>
          {projectionsFailed && (
            // The projections query opts out of the toast, so its failure is said here.
            <div className="py-2">
              <Problem onRetry={() => void projections.refetch()}>Couldn't load projections</Problem>
            </div>
          )}
          {g.goals.length === 0 && <p className="py-2 text-muted">No goals yet</p>}
          {weightGoal && <GoalRow goal={weightGoal} projection={byGoal.get(weightGoal.id)} failed={projectionsFailed} today={today} />}
          {lifts.map((x) => (
            <GoalRow key={x.id} goal={x} projection={byGoal.get(x.id)} failed={projectionsFailed} today={today} />
          ))}
        </div>
      )}
      <GoalsSheet open={open} onClose={() => setOpen(false)} historyNames={historyNames} />
    </section>
  );
}
