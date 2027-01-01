import type { ReactNode } from "react";
import { trendTone, type WeeklyReview } from "@dashboard/shared";
import { spokenDate } from "@/lib/dates";
import { kg1, n0, noun, plural } from "@/lib/number";
import { percentChange, signed } from "./format";
import { FoodBars, TrainingDots, WeekdayRow, WeightLine } from "./WeekStrips";

/** "Monday, Tuesday and Friday". */
const days = (dates: string[]) => {
  const names = dates.map((d) => spokenDate(d).split(" ")[0]!);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
};

/** A desktop's figures stand in a column this wide, left of the seven days. */
const COLUMNS = "lg:grid lg:grid-cols-[min(270px,30%)_minmax(0,1fr)]";

function Row({ label, figure, facts, spoken, strip }: { label: string; figure: ReactNode; facts: ReactNode; spoken: string; strip: ReactNode }) {
  return (
    <section aria-label={label} className={`${COLUMNS} lg:items-center`}>
      <div className="relative flex items-end justify-between gap-3 large-text:flex-wrap sm:justify-start sm:gap-5 lg:block lg:pr-6">
        <div className="figure shrink-0 text-[46px] lg:text-[clamp(56px,5.2vw,76px)] short:text-[56px]">{figure}</div>
        <div className="tnum min-w-0 text-right text-sm leading-tight large-text:text-left sm:text-left lg:mt-2.5">{facts}</div>
        {/* What the strip shows, in words; empty when the facts already say it. */}
        {spoken && <p className="sr-only">{spoken}</p>}
      </div>
      <div className="relative mt-2 lg:mt-0">{strip}</div>
    </section>
  );
}

/** Nothing that week: only the words. A dash, a flat line and seven stubs looked like a drawing that had failed. */
const Nothing = ({ label, children }: { label: string; children: string }) => (
  <section aria-label={label} className="relative">
    <p className="w-fit bg-bg py-1 pr-3 text-muted">{children}</p>
  </section>
);

/** Last week's training, food and weight down seven shared days. */
export function WeekRows({ review, goalKg }: { review: WeeklyReview; goalKg: number | null }) {
  const { current: c, previous: p, trainingTarget, foodTarget: t } = review;

  const change = percentChange(c.training.volume, p.training.volume);
  const trained = review.days.filter((d) => d.trained).map((d) => d.date);
  const over = review.days.filter((d) => d.kcal !== null && d.target !== null && d.kcal > d.target).map((d) => d.date);
  const weighed = review.days.filter((d) => d.weightKg !== null).map((d) => d.date);
  // As it is written: 2,550.3 of 2,550 would be amber beside its own target.
  const avgOver = t !== null && c.food.avgKcal !== null && Math.round(c.food.avgKcal) > t.calories;
  const now = c.weight.average;
  const before = p.weight.average;
  // From the change as shown: 80.52 against 80.49 reads "0.0", with no sign and no colour.
  const diff = now !== null && before !== null ? Math.round((now - before) * 10) / 10 : null;
  const tone = diff === null ? null : diff === 0 ? "neutral" : trendTone(before!, now!, goalKg);

  return (
    <div className="relative bg-bg">
      {/* The seven days' columns, dotted down through all three drawings. */}
      <div aria-hidden className="absolute top-14 right-0 bottom-6 left-0 grid grid-cols-7 lg:top-0 lg:left-[min(270px,30%)]">
        {review.days.map((d) => (
          <span key={d.date} className="w-px justify-self-center bg-[repeating-linear-gradient(180deg,var(--color-edge)_0_1px,transparent_1px_6px)]" />
        ))}
      </div>

      <div className="space-y-6 lg:space-y-7 short:space-y-4">
        <Row
          label="Training"
          figure={
            <>
              {trainingTarget > 0 ? `${c.training.days} of ${trainingTarget}` : c.training.days}
              <span className="ml-2 font-stretch-normal text-sm font-normal tracking-normal text-muted"> {noun(trainingTarget || c.training.days, "day")}</span>
            </>
          }
          facts={
            <>
              <p>{`${plural(c.training.sets, "set")}, ${n0(c.training.volume)} kg`}</p>
              {change && <p className="text-muted">{`${change} volume`}</p>}
            </>
          }
          spoken={trained.length ? `Trained ${days(trained)}` : "No training"}
          strip={<TrainingDots days={review.days} />}
        />
        {c.food.avgKcal === null || c.food.avgProteinG === null ? (
          <Nothing label="Food">No food logged</Nothing>
        ) : (
          <Row
            label="Food"
            figure={<span data-tone={avgOver ? "over" : undefined} className={avgOver ? "text-caution" : undefined}>{n0(c.food.avgKcal)}</span>}
            facts={
              <>
                <p>{t ? `kcal average of ${n0(t.calories)}` : "kcal average"}</p>
                <p className="text-muted">{`${n0(c.food.avgProteinG)}${t ? ` of ${n0(t.proteinG)}` : ""} g protein`}</p>
                <p className="text-muted">{`${plural(c.food.daysLogged, "day")} logged`}</p>
              </>
            }
            spoken={over.length ? `Over target on ${days(over)}` : t ? "No day over target" : ""}
            strip={<FoodBars days={review.days} />}
          />
        )}
        {now === null ? (
          <Nothing label="Weight">No weigh-ins</Nothing>
        ) : (
          <Row
            label="Weight"
            figure={kg1(now)}
            facts={
              <>
                <p>kg average</p>
                {before !== null && (
                  <p className="text-muted">
                    <span data-tone={tone ?? undefined} className={tone === "good" ? "text-good" : "text-text"}>
                      {signed(diff!, 1)}
                    </span>{" "}
                    on the week before
                  </p>
                )}
                <p className="text-muted">{plural(c.weight.weighIns, "weigh-in")}</p>
              </>
            }
            spoken={`Weighed in on ${days(weighed)}`}
            strip={<WeightLine days={review.days} />}
          />
        )}
      </div>

      <div className={`${COLUMNS} relative mt-1`}>
        <span className="hidden lg:block" />
        <WeekdayRow days={review.days} />
      </div>
    </div>
  );
}
