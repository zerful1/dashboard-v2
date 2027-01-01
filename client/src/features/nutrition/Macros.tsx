import { ScaleBar } from "@/components/ui/ScaleBar";
import { cn } from "@/lib/cn";
import type { MacroBar } from "./deriveDay";

/** Protein, carbs and fat against their targets, each on a scale marked in even lengths of grams. */
export function Macros({ bars }: { bars: MacroBar[] }) {
  return (
    <div>
      {bars.map((b) => (
        <div key={b.key} className="grid min-h-8 grid-cols-[3.875rem_minmax(0,1fr)_5.25rem] items-center gap-x-2.5 large-text:mb-3 large-text:grid-cols-[minmax(0,1fr)_auto] large-text:*:[[role=img]]:order-last large-text:*:[[role=img]]:col-span-2 xl:grid-cols-[4.375rem_minmax(0,1fr)_5.75rem]">
          <span>{b.label}</span>
          <ScaleBar value={b.eaten} target={b.target} over={b.over} unit={b.key === "fat" ? 10 : 50} label={`${b.label} ${b.eaten} of ${b.target} grams`} />
          <span aria-hidden="true" className={cn("figure text-right text-[1.1875rem] font-normal whitespace-nowrap", b.over && "text-caution")}>
            {b.eaten} <span className="text-muted">/ {b.target} g</span>
          </span>
        </div>
      ))}
    </div>
  );
}
