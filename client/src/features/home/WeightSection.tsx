import { Link } from "react-router-dom";
import type { Goal } from "@dashboard/shared";
import { Problem } from "@/components/ui/Problem";
import type { WeightSummary } from "@/features/weight/deriveWeight";
import { kg1 } from "@/lib/number";
import { WeightSparkline } from "@/features/weight/WeightChart";
import { rateLine } from "@/features/weight/weightText";

export interface HomeWeight {
  summary: WeightSummary;
  /** The weight goal: the rate is green toward it, and neutral once it is reached. */
  goal: Pick<Goal, "target_kg" | "start_kg"> | null;
  isError: boolean;
}

/** The latest weigh-in and the Weight page's rate beside it, green only toward the goal. */
export function WeightSection({ weight, wide = false, onRetry }: { weight: HomeWeight; wide?: boolean; onRetry?: () => void }) {
  if (weight.isError) return <Problem onRetry={onRetry}>Couldn&apos;t load your weight</Problem>;
  const { summary, goal } = weight;
  if (summary.latest === null) return null;
  const rate = rateLine(summary.fit, goal);
  const words =
    rate.kind === "rate" ? (
      <span data-tone={rate.tone} className={rate.tone === "good" ? "text-good" : "text-muted"}>
        <span aria-hidden="true" className="mr-1.5">
          {rate.arrow}
        </span>
        <span>{rate.text}</span>
      </span>
    ) : (
      <span className="text-muted">{rate.kind === "flat" ? "Flat" : rate.kind === "stale" ? "No weigh-in in 7 days" : "Not enough weigh-ins for a rate"}</span>
    );
  const kg = (
    <>
      {kg1(summary.latest)}
      <span className="sr-only"> kg</span>
    </>
  );

  if (wide) {
    return (
      <Link to="/weight" className="block">
        <h2 className="place text-xl xl:text-[1.375rem]">Weigh-in</h2>
        <span data-glide="kg" className="figure mt-4 mb-3.5 -ml-[0.055em] inline-block text-[76px] xl:text-[92px]">
          {kg}
        </span>
        <span data-glide="weight" className="block">
          <span className="mb-3.5 block w-[170px] max-w-full">
            <WeightSparkline line={summary.line.slice(-30)} />
          </span>
          {words}
        </span>
      </Link>
    );
  }
  return (
    <Link to="/weight" className="flex min-h-16 w-max max-w-full items-end gap-3.5">
      <span data-glide="kg" className="figure text-[62px]">
        {kg}
      </span>
      <span data-glide="weight" className="min-w-0 text-sm leading-tight">
        <span className="mb-1 block w-24 max-w-full">
          <WeightSparkline line={summary.line.slice(-30)} />
        </span>
        {words}
      </span>
    </Link>
  );
}
