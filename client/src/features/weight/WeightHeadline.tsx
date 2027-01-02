import type { CompositionLine, Goal } from "@dashboard/shared";
import { NoFigure } from "@/components/ui/NoFigure";
import { kg1 } from "@/lib/number";
import type { WeightSummary } from "./deriveWeight";
import { goalLine, latestText, rateLine } from "./weightText";

interface Props {
  summary: WeightSummary;
  today: string;
  /** The weight goal, or null with none. */
  goal: Goal | null;
  /** The goals could not be loaded, and none are saved to show. */
  goalsFailed: boolean;
  /** What the weight is made of (compositionLine), or null with too little to say. */
  composition: CompositionLine | null;
  /** The lifts it is worked out from are still on their way. */
  compositionPending?: boolean;
}

const TONE_CLASS = { good: "text-good", caution: "text-caution", neutral: "text-text" } as const;

/** The 7-day average, as big as the page allows. */
export function WeightAverage({ average }: { average: number | null }) {
  return (
    <div>
      <p className="text-[1.0625rem]">7-day average</p>
      {/* Keyed on the value, so a new one arrives again. */}
      <p key={average ?? "none"} className="figure arrive mt-3 -ml-[0.07em] text-[min(164px,42vw)] sideways:text-[26vh] font-[250] tracking-[-0.05em] whitespace-nowrap lg:text-[min(230px,29vh)] short:text-[20vh]">
        {average === null ? (
          <NoFigure />
        ) : (
          <>
            <span>{kg1(average)}</span>
            <span className="text-[34px] font-[350] tracking-normal text-muted"> kg</span>
          </>
        )}
      </p>
    </div>
  );
}

/** Where the weight is heading, in words: Insights' rate, the last weigh-in, the goal's projection, what it is made of. */
export function WeightFacts({ summary, today, goal, goalsFailed, composition, compositionPending = false }: Props) {
  const rate = rateLine(summary.fit, goal);
  const stale = summary.average7 === null;
  const aim = goal && goalLine(goal, summary.points, today);
  return (
    <div className="lg:text-[1.0625rem]">
      <p className="tnum text-[1.1875rem] leading-tight font-bold font-stretch-[110%] lg:text-[1.3125rem]">
        {summary.latest === null ? (
          <span className="text-muted">No weigh-ins yet</span>
        ) : stale || rate.kind === "stale" ? (
          <span className="text-muted">No weigh-in in 7 days</span>
        ) : rate.kind === "rate" ? (
          <span data-tone={rate.tone} className={rate.tone === "good" ? "text-good" : "text-text"}>
            {rate.text}
          </span>
        ) : rate.kind === "flat" ? (
          <span>Flat</span>
        ) : (
          <span className="text-[0.9375rem] font-medium text-muted lg:text-[1.0625rem]">
            Not enough weigh-ins for a rate {`(${rate.have}\u00a0of\u00a0${rate.need})`}
          </span>
        )}
      </p>
      {summary.latest !== null && summary.latestDate !== null && (
        <p className="tnum mt-1.5">{latestText(summary.latest, summary.latestDate, today)}</p>
      )}
      {goalsFailed ? (
        <p className="mt-0.5 text-muted">Couldn&apos;t load your goal</p>
      ) : (
        aim && (
          <p className="tnum mt-0.5">
            {aim.target} {aim.status && <span className="text-muted">{aim.status}</span>}
          </p>
        )
      )}
      {/* Not beside "No weigh-in in 7 days": the rate holds back, so this does too. */}
      {composition && !stale && (
        <p className="mt-3">
          <span data-tone={composition.tone} className={`font-[650] ${TONE_CLASS[composition.tone]}`}>
            {composition.verdict}
          </span>
          <span className="block text-sm text-muted">{composition.detail}</span>
        </p>
      )}
      {/* Its room, so the chart below stays put when the lifts arrive. */}
      {compositionPending && !stale && summary.fit.status === "fit" && (
        <p aria-hidden="true" className="mt-3">
          &nbsp;<span className="block text-sm">&nbsp;</span>
        </p>
      )}
    </div>
  );
}
