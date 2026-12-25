import { useMemo, type RefObject } from "react";
import { Button } from "@/components/ui/Button";
import type { useYear } from "@/hooks/useYear";
import { CutTitle } from "@/land/CutTitle";
import { GATE_BOX } from "@/land/places";
import { cn } from "@/lib/cn";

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
    const kg = year.weights.filter(mine).sort((a, b) => a.date.localeCompare(b.date));
    return {
      workouts: new Set(year.days.sessions.filter(mine).map((s) => s.date)).size,
      change: kg.length > 1 ? kg[kg.length - 1]!.weight_kg - kg[0]!.weight_kg : null,
    };
  }, [name, today, year.weights, year.days]);

  return (
    <div className={cn("flex items-end justify-between gap-4 px-5 pt-1.5 pb-2.5 sideways:col-start-2 lg:block lg:p-0 lg:pb-8", editing && "max-lg:hidden")}>
      <h1 className="sr-only">{name}</h1>
      <div ref={column} className="min-w-0 flex-1">
        <CutTitle rows={[name]} box={GATE_BOX} width={width} most={most} />
      </div>
      <div className="text-right text-sm leading-none whitespace-nowrap lg:mt-3 lg:flex lg:gap-6 lg:text-left">
        <p>
          <span className="figure text-[27px] font-[350] lg:text-[34px]">{summary.workouts}</span>{" "}
          <span className="text-muted">{summary.workouts === 1 ? "workout" : "workouts"}</span>
        </p>
        {summary.change !== null && (
          <p className="mt-[9px] lg:mt-0">
            <span className="figure text-[27px] font-[350] lg:text-[34px]">
              {summary.change < 0 ? "−" : "+"}
              {Math.abs(summary.change).toFixed(1)}
            </span>{" "}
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
