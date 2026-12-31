import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { n0 } from "@/lib/number";
import { Macros } from "./Macros";
import type { DaySummary } from "./deriveDay";

/** The open day: what's left, or eaten with no target, as one huge figure over the macros. */
export function DayFigure({
  summary,
  wide = false,
  onSetTargets,
  action,
}: {
  summary: DaySummary;
  wide?: boolean;
  onSetTargets: () => void;
  /** The phone's Add food, beside the unit. */
  action?: ReactNode;
}) {
  const { kcal, target, left, bars } = summary;
  const over = left !== null && left < 0;
  const figure = target === null || left === null ? kcal : Math.abs(left);
  const unit = target === null ? "kcal eaten" : over ? "kcal over" : "kcal left";
  return (
    <div>
      {/* Amber only past the target: the signal colour's one job. */}
      <p
        data-part="figure"
        className={cn(
          // Its glyph box is far taller than its line, and would swallow taps meant for the words above.
          "figure pointer-events-none -ml-[0.07em] font-[250] tracking-[-0.05em]",
          wide ? "mb-[0.08em] text-[min(210px,27vh,14vw)]" : "text-[min(164px,42vw)] sideways:text-[26vh]",
          over && "text-caution",
        )}
      >
        {n0(figure)}
      </p>
      {/* Clear of the comma, which hangs well under the figures. */}
      <div className="mt-6 flex flex-wrap items-start justify-between gap-3 lg:mt-4">
        <div className="relative min-w-0 flex-[1_0_7rem] pl-[34px]">
          <svg aria-hidden="true" width="26" height="26" className="absolute -top-3.5 left-0 overflow-visible text-muted">
            <path d="M3 -6V12L14 27H26" fill="none" stroke="currentColor" />
          </svg>
          <p className="text-lg">{unit}</p>
          {target ? (
            <p className="tnum text-muted">
              {n0(kcal)} eaten of {n0(target.calories)}
            </p>
          ) : (
            <Button variant="ghost" className="text-muted decoration-dim hover:text-text" onClick={onSetTargets}>
              Set targets
            </Button>
          )}
        </div>
        {action}
      </div>
      {bars.length > 0 && (
        <div className="mt-3">
          <Macros bars={bars} />
        </div>
      )}
    </div>
  );
}
