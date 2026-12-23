import { useEffect, useState } from "react";
import { shiftISO } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { DateSelector } from "@/components/ui/DateSelector";
import { isSaving, useDiary } from "@/hooks/useDiary";
import { prettyDate } from "@/lib/dates";
import { groupByMeal, type Meal } from "./meals";

export function CopyDaySheet({
  open,
  onClose,
  to,
  copy,
}: {
  open: boolean;
  onClose: () => void;
  to: string;
  copy: ReturnType<typeof useDiary>["copyDay"];
}) {
  const [from, setFrom] = useState(() => shiftISO(to, -1));
  /** Null: the whole day. */
  const [meal, setMeal] = useState<Meal | null>(null);
  useEffect(() => {
    if (!open) return;
    setFrom(shiftISO(to, -1));
    setMeal(null);
  }, [open, to]);

  // Read only for the count and the meals, and only while the sheet is open.
  const source = useDiary(from, { enabled: open });
  // A row still saving has no server id to send.
  const meals = groupByMeal(source.entries.filter((e) => !isSaving(e)));
  // Falls back to the whole day if a refetch empties the meal picked; the choice and the button both say so.
  const picked = meals.find((g) => g.meal === meal) ?? null;
  const n = picked ? picked.entries.length : source.entries.length;
  const same = from === to;
  // A failed read is unknown, not empty: the global toast reports it, so claim nothing here.
  const empty = !source.isPending && !source.isError && n === 0;
  // Disabled while pending: there is no optimistic write to hide a double tap behind.
  const blocked = same || source.isPending || source.isError || n === 0 || copy.isPending;

  return (
    <Sheet open={open} onClose={onClose} title={`Copy into ${prettyDate(to)}`}>
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted">Copy from</span>
          <DateSelector
            value={from}
            onChange={(d) => {
              setFrom(d);
              setMeal(null);
            }}
          />
        </div>
        {!same && meals.length > 0 && (
          // Wraps: five choices don't fit across a phone.
          <div role="group" aria-label="What to copy" className="flex flex-wrap gap-2">
            <Button variant={picked ? "subtle" : "selected"} aria-pressed={!picked} onClick={() => setMeal(null)}>
              Whole day
            </Button>
            {meals.map((g) => (
              <Button
                key={g.meal}
                variant={picked === g ? "selected" : "subtle"}
                aria-pressed={picked === g}
                onClick={() => setMeal(g.meal)}
              >
                {g.meal}
              </Button>
            ))}
          </div>
        )}
        {same && <p className="text-sm text-muted">Pick a different day.</p>}
        {!same && empty && <p className="text-sm text-muted">Nothing logged on {prettyDate(from)}.</p>}
        <Button
          className="w-full"
          disabled={blocked}
          loading={copy.isPending}
          onClick={() =>
            copy.mutate({ from, to, ...(picked && { ids: picked.entries.map((e) => e.id) }) }, { onSuccess: onClose })
          }
        >
          {n > 0 && !same ? `Copy ${n} ${n === 1 ? "food" : "foods"} from ${prettyDate(from)}` : "Copy"}
        </Button>
      </div>
    </Sheet>
  );
}
