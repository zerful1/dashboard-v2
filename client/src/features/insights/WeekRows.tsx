import type { ReactNode } from "react";
import { trendTone, type WeeklyReview } from "@dashboard/shared";
import { spokenDate } from "@/lib/dates";
import { percentChange, signed } from "./format";
import { FoodBars, TrainingDots, WeekdayRow, WeightLine } from "./WeekStrips";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "Monday, Tuesday and Friday". */
const days = (dates: string[]) => {
  const names = dates.map((d) => spokenDate(d).split(" ")[0]!);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
};

/** The empty "—": decoration, so dim (CLAUDE.md). */
const Dash = () => <span className="text-dim">—</span>;

/** A desktop's figures stand in a column this wide, left of the seven days. */
const COLUMNS = "lg:grid lg:grid-cols-[min(270px,30%)_minmax(0,1fr)]";

function Row({ label, figure, facts, spoken, strip }: { label: string; figure: ReactNode; facts: ReactNode; spoken: string; strip: ReactNode }) {
  return (
    <section aria-label={label} className={`${COLUMNS} lg:items-center`}>
      <div className="relative flex items-end justify-between gap-3 lg:block lg:pr-6">
        <div className="figure shrink-0 text-[46px] lg:text-[clamp(56px,5.2vw,76px)]">{figure}</div>
        <div className="tnum min-w-0 text-right text-sm leading-tight lg:mt-2.5 lg:text-left">{facts}</div>
        {/* What the strip shows, in words; empty when the facts already say it. */}
        {spoken && <p className="sr-only">{spoken}</p>}
      </div>
      <div className="relative mt-2 lg:mt-0">{strip}</div>
    </section>
  );
}

/** Last week's training, food and weight down seven shared days. */
export function WeekRows({ review, goalKg }: { review: WeeklyReview; goalKg: number | null }) {
  const { current: c, previous: p, trainingTarget, foodTarget: t } = review;

  const change = percentChange(c.training.volume, p.training.volume);
  const trained = review.days.filter((d) => d.trained).map((d) => d.date);
  const over = t ? review.days.filter((d) => d.kcal !== null && d.kcal > t.calories).map((d) => d.date) : [];
  const weighed = review.days.filter((d) => d.weightKg !== null).map((d) => d.date);
  const avgOver = t !== null && c.food.avgKcal !== null && c.food.avgKcal > t.calories;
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

      <div className="space-y-6 lg:space-y-7">
        <Row
          label="Training"
          figure={
            trainingTarget > 0 ? (
              <>
                {c.training.days} of {trainingTarget}
                <span className="sr-only"> days</span>
              </>
            ) : (
              <>
                {c.training.days}
                <span className="ml-2 text-sm font-normal tracking-normal text-muted">{c.training.days === 1 ? "day" : "days"}</span>
              </>
            )
          }
          facts={
            <>
              <p>{`${plural(c.training.sets, "set", "sets")}, ${n0(c.training.volume)} kg`}</p>
              {change && <p className="text-muted">{`${change} volume`}</p>}
            </>
          }
          spoken={trained.length ? `Trained ${days(trained)}` : "No training"}
          strip={<TrainingDots days={review.days} />}
        />
        <Row
          label="Food"
          figure={
            c.food.avgKcal === null ? (
              <Dash />
            ) : (
              <span data-tone={avgOver ? "over" : undefined} className={avgOver ? "text-caution" : undefined}>{n0(c.food.avgKcal)}</span>
            )
          }
          facts={
            c.food.avgKcal === null || c.food.avgProteinG === null ? (
              <p>No food logged</p>
            ) : (
              <>
                <p>{t ? `kcal average of ${n0(t.calories)}` : "kcal average"}</p>
                <p className="text-muted">{`${n0(c.food.avgProteinG)}${t ? ` of ${n0(t.proteinG)}` : ""} g protein`}</p>
                <p className="text-muted">{`${plural(c.food.daysLogged, "day", "days")} logged`}</p>
              </>
            )
          }
          spoken={over.length ? `Over target on ${days(over)}` : t && c.food.daysLogged ? "No day over target" : ""}
          strip={<FoodBars days={review.days} target={t?.calories ?? null} />}
        />
        <Row
          label="Weight"
          figure={now === null ? <Dash /> : now.toFixed(1)}
          facts={
            now === null ? (
              <p>No weigh-ins</p>
            ) : (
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
                <p className="text-muted">{plural(c.weight.weighIns, "weigh-in", "weigh-ins")}</p>
              </>
            )
          }
          spoken={weighed.length ? `Weighed in on ${days(weighed)}` : ""}
          strip={<WeightLine days={review.days} />}
        />
      </div>

      <div className={`${COLUMNS} relative mt-1`}>
        <span className="hidden lg:block" />
        <WeekdayRow days={review.days} />
      </div>
    </div>
  );
}
