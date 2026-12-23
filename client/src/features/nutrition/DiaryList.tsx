import { List } from "@/components/ui/List";
import { isSaving } from "@/hooks/useDiary";
import type { FoodLogEntry } from "@dashboard/shared";
import { groupByMeal } from "./meals";

/** logged_at is an INSTANT (timestamptz), so parsing it into a Date is right; the string rule is for `date` columns. */
export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function amountOf(e: Pick<FoodLogEntry, "quantity" | "unit">): string {
  if (e.unit === "g") return `${fmt(e.quantity)} g`;
  return e.quantity === 1 ? "1 serving" : `${fmt(e.quantity)} servings`;
}

/** "P 7 · C 36 · F 4", as the amount step writes them. */
export function macrosOf(e: Pick<FoodLogEntry, "protein_g" | "carbs_g" | "fat_g">): string {
  return `P ${Math.round(e.protein_g)} · C ${Math.round(e.carbs_g)} · F ${Math.round(e.fat_g)}`;
}

export function DiaryList({ entries, onSelect }: { entries: FoodLogEntry[]; onSelect: (e: FoodLogEntry) => void }) {
  if (entries.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted">
        Nothing logged
      </p>
    );
  }
  return (
    <div className="space-y-5">
      {groupByMeal(entries).map((g) => (
        <section key={g.meal} aria-label={g.meal}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <h2 className="lbl">{g.meal}</h2>
            <span className="tnum text-xs text-muted">{Math.round(g.kcal).toLocaleString()} kcal</span>
          </div>
          <List>
            {g.entries.map((e) => (
              <button
                key={e.id}
                // Not yet saved: it has no server id to edit or delete.
                disabled={isSaving(e)}
                onClick={() => onSelect(e)}
                className="flex w-full items-center gap-3 py-3 text-left hover:bg-accent/5 disabled:opacity-60"
              >
                <span className="tnum w-11 shrink-0 text-xs text-muted">{timeOf(e.logged_at)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">
                    <span>{e.name}</span> <span className="text-muted">· {amountOf(e)}</span>
                  </span>
                  <span className="tnum mt-0.5 block truncate text-xs text-muted">{macrosOf(e)}</span>
                </span>
                <span className="tnum text-sm font-bold">{Math.round(e.calories)}</span>
              </button>
            ))}
          </List>
        </section>
      ))}
    </div>
  );
}
