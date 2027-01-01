import { isSaving } from "@/hooks/useDiary";
import { round2, type FoodLogEntry } from "@dashboard/shared";
import { Node } from "@/features/home/Node";
import { FOCUS } from "@/lib/focus";
import { cn } from "@/lib/cn";
import { n0 } from "@/lib/number";
import { groupByMeal, type Meal } from "./meals";

/** logged_at is an INSTANT (timestamptz), so parsing it into a Date is right; the string rule is for `date` columns. */
export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}


/** These keep each figure on one line with its unit. */
export function amountOf(e: Pick<FoodLogEntry, "quantity" | "unit">): string {
  if (e.unit === "g") return `${round2(e.quantity)}\u00a0g`;
  return e.quantity === 1 ? "1\u00a0serving" : `${round2(e.quantity)}\u00a0servings`;
}

export function macrosOf(e: Pick<FoodLogEntry, "protein_g" | "carbs_g" | "fat_g">): string {
  return `${Math.round(e.protein_g)}\u00a0g protein, ${Math.round(e.carbs_g)}\u00a0g carbs, ${Math.round(e.fat_g)}\u00a0g fat`;
}

/** Two lines may not hold all of the name, and would cut off the amount after it. */
const isLong = (e: FoodLogEntry) => e.name.length + amountOf(e).length > 56;

export function DiaryList({ entries, onSelect }: { entries: FoodLogEntry[]; onSelect: (e: FoodLogEntry) => void }) {
  if (entries.length === 0) return <EmptyRoad />;
  const groups = groupByMeal(entries);
  return (
    <div className="space-y-4">
      {groups.map((g, i) => (
        <section key={g.meal} aria-label={g.meal} className="relative pl-10">
          {/* The road on to the next meal. */}
          {i < groups.length - 1 && (
            <span aria-hidden="true" className="absolute top-[22px] -bottom-[38px] left-[10.5px] border-l border-accent" />
          )}
          <Node state="passed" className="top-[22px] left-[11px]" />
          <div className="flex min-h-11 items-center justify-between gap-x-3 large-text:flex-wrap">
            <h2 className="place text-base">{g.meal}</h2>
            <span className="figure text-2xl font-normal tracking-normal whitespace-nowrap">
              {n0(g.kcal)} kcal
            </span>
          </div>
          {g.entries.map((e) => (
            <button
              key={e.id}
              data-row
              // Not yet saved: it has no server id to edit or delete.
              disabled={isSaving(e)}
              onClick={() => onSelect(e)}
              className={cn("flex min-h-12 w-full items-baseline gap-3 py-1.5 text-left hover:bg-accent/5 disabled:opacity-60", FOCUS)}
            >
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 [overflow-wrap:anywhere] large-text:line-clamp-none">
                  {/* Its own way round: an Arabic name put the figure and its "g" at two ends. */}
                  <bdi>{e.name}</bdi> {!isLong(e) && <span className="text-[0.8125rem] text-muted">{amountOf(e)}</span>}
                </span>
                <span className="tnum flex flex-wrap gap-x-3 text-[0.8125rem] text-muted">
                  {isLong(e) && <span>{amountOf(e)}</span>}
                  <span>{timeOf(e.logged_at)}</span>
                  <span>{macrosOf(e)}</span>
                </span>
              </span>
              <span className="figure text-[1.1875rem] font-normal tracking-normal">
                {n0(e.calories)}
                <span className="sr-only"> kcal</span>
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

/** Where each meal's empty stop sits: the node's centre, in px. */
const STOPS: [Meal, number, number][] = [
  ["Breakfast", 19, 13],
  ["Lunch", 83, 71],
  ["Snacks", 51, 129],
  ["Dinner", 115, 187],
];

/** A day with nothing in it: the four meals as stops still ahead, on a road not yet taken. */
function EmptyRoad() {
  return (
    <div>
      {/* The stops say it to the eye. */}
      <p className="sr-only">Nothing logged</p>
      <div aria-hidden="true" className="relative mt-3 h-[204px]">
        <svg width="140" height="204" className="absolute top-0 left-0 overflow-visible text-muted">
          <path d={`M19 -8L${STOPS.map(([, x, y]) => `${x} ${y}`).join("L")}`} fill="none" stroke="currentColor" strokeDasharray="5 5" />
        </svg>
        {STOPS.map(([meal, x, y]) => (
          <div key={meal}>
            <Node style={{ left: x, top: y }} />
            <p className="place absolute -translate-y-1/2 text-base whitespace-nowrap text-muted" style={{ left: x + 34, top: y }}>
              {meal} <span className="font-normal font-stretch-normal">–</span>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
