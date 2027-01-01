import { useMemo, type RefObject } from "react";
import { shiftISO, weightAverage, type WeighInPoint } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import type { useYear } from "@/hooks/useYear";
import { CutTitle } from "@/land/CutTitle";
import { GATE_BOX } from "@/land/places";
import { signed } from "@/features/insights/format";
import { cn } from "@/lib/cn";
import { noun } from "@/lib/number";

/** From the first week's average to the last one's: a single weigh-in can be a kilo or two out. None until the two are apart. */
function change(points: WeighInPoint[], first: string, last: string): number | null {
  const [firstWeek, lastWeek] = [shiftISO(first, 6), shiftISO(last, -6)];
  return firstWeek < lastWeek ? weightAverage(points, lastWeek, last)! - weightAverage(points, first, firstWeek)! : null;
}

/** The year cut out of the land, its totals, and on a desktop the way into a flight. */
export function YearHead({ name, today, year, column, width, most, editing, onFly }: {
  /** The year of the day picked. */
  name: string;
  today: string;
  year: Pick<ReturnType<typeof useYear>, "days" | "weights">;
  /** Measured for `width`, which the year is cut to fit. */
  column: RefObject<HTMLDivElement | null>;
  width: number;
  /** The tallest the year is cut, in px. */
  most: number;
  /** The time off form is open, and a phone needs the room. */
  editing: boolean;
  /** Takes off, where a button here does that. */
  onFly?: () => void;
}) {
  const summary = useMemo(() => {
    const mine = (e: { date: string }) => e.date.startsWith(name) && e.date <= today;
    const kg = year.weights.filter(mine).map((e) => ({ date: e.date, kg: e.weight_kg })).sort((a, b) => a.date.localeCompare(b.date));
    return {
      workouts: new Set(year.days.sessions.filter(mine).map((s) => s.date)).size,
      change: kg.length > 1 ? change(kg, kg[0]!.date, kg[kg.length - 1]!.date) : null,
    };
  }, [name, today, year.weights, year.days]);

  return (
    <div className={cn("flex items-end justify-between gap-4 large-text:flex-wrap px-5 pt-1.5 pb-2.5 sideways:col-start-2 lg:block lg:p-0 lg:pb-8", editing && "max-lg:hidden")}>
      <h1 className="sr-only">{name}</h1>
      <div ref={column} className="min-w-0 flex-1 large-text:basis-full">
        <CutTitle rows={[name]} box={GATE_BOX} width={width} most={most} />
      </div>
      <div className="text-right text-sm leading-none whitespace-nowrap large-text:text-left lg:mt-3 lg:flex lg:gap-6 lg:text-left">
        <p>
          <span className="figure text-[1.6875rem] font-[350] lg:text-[34px]">{summary.workouts}</span>{" "}
          <span className="text-muted">{noun(summary.workouts, "workout")}</span>
        </p>
        {summary.change !== null && (
          <p className="mt-[9px] lg:mt-0">
            <span className="figure text-[1.6875rem] font-[350] lg:text-[34px]">{signed(summary.change, 1)}</span>{" "}
            <span className="text-muted">kg</span>
          </p>
        )}
      </div>
      {onFly && (
        <Button variant="ghost" className="mt-3" onClick={onFly}>
          Fly over it
        </Button>
      )}
    </div>
  );
}
