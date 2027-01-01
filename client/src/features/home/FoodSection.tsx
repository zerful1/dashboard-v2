import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Arrow } from "@/components/ui/Arrow";
import { Elbow } from "@/components/ui/Elbow";
import { Problem } from "@/components/ui/Problem";
import { cn } from "@/lib/cn";
import { n0 } from "@/lib/number";
import type { DaySummary } from "@/features/nutrition/deriveDay";
import { Macros } from "@/features/nutrition/Macros";
import type { useDiary } from "@/hooks/useDiary";

export interface HomeFood {
  day: DaySummary;
  isError: boolean;
  addEntry: ReturnType<typeof useDiary>["addEntry"];
}

/** Today's food: what's left (or eaten, with no target), and Add food. */
export function FoodSection({ food, prominent = false, wide = false, onAdd, onRetry }: {
  food: HomeFood;
  prominent?: boolean;
  wide?: boolean;
  onAdd: () => void;
  onRetry?: () => void;
}) {
  if (food.isError) return <Problem onRetry={onRetry}>Couldn&apos;t load your food</Problem>;
  const { kcal, target, left, bars } = food.day;
  const over = left !== null && left < 0;
  const figure = target === null || left === null ? kcal : Math.abs(left);
  const unit = target === null ? "kcal eaten" : over ? "kcal over" : "kcal left";
  const setTargets = target === null && (
    <Link to="/nutrition" className="inline-flex min-h-11 items-center text-muted underline decoration-dim underline-offset-[6px] hover:text-text">
      Set targets
    </Link>
  );
  // Amber only past the target: the signal colour's one job.
  const number = (size: string) => (
    <Link to="/nutrition" className="block w-max max-w-full">
      <span className="sr-only">Food </span>
      <span data-glide="kcal" className={cn("figure inline-block", size, over && "text-caution")}>
        {n0(figure)}
      </span>
      <span className="sr-only">{unit}</span>
    </Link>
  );
  const add = prominent ? (
    <Button onClick={onAdd}>Add food</Button>
  ) : (
    <Button variant="ghost" onClick={onAdd}>
      Add food
      <Arrow />
    </Button>
  );

  if (wide) {
    return (
      <>
        {prominent && <h2 className="place text-xl xl:text-[1.375rem]">Food</h2>}
        <div className={prominent ? "mt-[18px] mb-6 snug:mt-3 snug:mb-6 short:mb-4 low:mt-1" : "mt-1 mb-3.5"}>
          {number(prominent ? "-ml-[0.055em] text-[min(250px,32vh,18vw)] font-[250] tracking-[-0.05em] snug:text-[min(24vh,18vw)] short:text-[min(22vh,18vw)] low:text-[min(100vh-516px,21vh)]" : "-ml-[0.055em] text-[76px] xl:text-[92px]")}
        </div>
        {/* A laptop's window has no height left for the button under the bars. */}
        <div data-glide="food" className={cn(prominent && "snug:grid snug:grid-cols-[max-content_1fr] snug:items-center snug:gap-x-[26px] snug:gap-y-4 low:gap-y-1.5")}>
          <div className={cn("mb-4 flex flex-wrap items-center gap-x-[26px]", prominent && "snug:mb-0")}>
            <span aria-hidden="true">{unit}</span>
            {!prominent && add}
          </div>
          <div className={cn("max-w-[560px]", prominent && "snug:col-span-2 snug:row-start-2")}>{bars.length > 0 ? <Macros bars={bars} /> : setTargets}</div>
          {prominent && <div className="mt-[26px] snug:mt-0">{add}</div>}
        </div>
      </>
    );
  }
  if (prominent) {
    return (
      <>
        {number("-ml-[0.07em] text-[min(172px,44vw)] sideways:text-[26vh] font-[250] tracking-[-0.05em]")}
        <div data-glide="food">
          <div className="mt-4 mb-2 flex items-center justify-between">
            <span aria-hidden="true" className="relative pl-[34px] text-lg">
              <Elbow up={6} />
              {unit}
            </span>
            {add}
          </div>
          {bars.length > 0 ? <Macros bars={bars} /> : setTargets}
        </div>
      </>
    );
  }
  return (
    <div className="flex items-end gap-3">
      {number("-ml-[0.06em] text-[74px]")}
      <div data-glide="food" className="-mb-2.5 leading-tight">
        <span aria-hidden="true" className="text-muted">
          {unit}
        </span>
        <span className="flex flex-wrap items-center gap-x-5">
          {add}
          {setTargets}
        </span>
      </div>
    </div>
  );
}
