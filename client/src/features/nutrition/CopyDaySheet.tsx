import { useEffect, useState } from "react";
import { shiftISO } from "@dashboard/shared";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { SheetAction } from "@/components/ui/SheetAction";
import { DateSelector } from "@/components/ui/DateSelector";
import { Problem } from "@/components/ui/Problem";
import { isSaving, useDiary } from "@/hooks/useDiary";
import { listDate } from "@/lib/dates";
import { n0, plural } from "@/lib/number";
import { amountOf } from "./DiaryList";
import { groupByMeal, type Meal } from "./meals";

export function CopyDaySheet({
  open,
  onClose,
  to,
  today,
  copy,
}: {
  open: boolean;
  onClose: () => void;
  to: string;
  today: string;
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
  // A failed read is unknown, not empty.
  const failed = source.isError && !source.hasData;
  const empty = source.hasData && n === 0;
  // Disabled while pending: there is no optimistic write to hide a double tap behind.
  const blocked = same || n === 0 || copy.isPending;

  // What the button would copy, listed so it can be checked before it is.
  const listed = same ? [] : picked ? picked.entries : source.entries;

  return (
    <Sheet open={open} onClose={onClose} title={`Copy into ${listDate(to, today)}`}>
      <div className="space-y-3">
        <div>
          <span className="lbl block">Copy from</span>
          <DateSelector
            value={from}
            today={today}
            onChange={(d) => {
              setFrom(d);
              setMeal(null);
            }}
          />
        </div>
        {!same && meals.length > 0 && (
          // Close together, so all five fit on a line of a phone; a narrower one wraps.
          <div role="group" aria-label="What to copy" className="-mx-1.5 flex flex-wrap">
            <Button variant={picked ? "subtle" : "selected"} aria-pressed={!picked} onClick={() => setMeal(null)} className="px-1.5">
              Whole day
            </Button>
            {meals.map((g) => (
              <Button
                key={g.meal}
                variant={picked === g ? "selected" : "subtle"}
                aria-pressed={picked === g}
                onClick={() => setMeal(g.meal)}
                className="px-1.5"
              >
                {g.meal}
              </Button>
            ))}
          </div>
        )}
        {same && <p className="text-muted">Pick a different day.</p>}
        {!same && failed && <Problem onRetry={() => void source.refetch()}>Couldn&apos;t load that day</Problem>}
        {!same && empty && <p className="text-muted">Nothing logged on {listDate(from, today)}.</p>}
        {listed.length > 0 && (
          <ul>
            {listed.map((e) => (
              <li key={e.id} className="flex min-h-[46px] items-center gap-3 border-t border-raised py-2">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <bdi>{e.name}</bdi> <span className="text-muted">{amountOf(e)}</span>
                </span>
                <span className="figure text-xl font-normal tracking-normal">{n0(e.calories)}</span>
              </li>
            ))}
          </ul>
        )}
        <SheetAction>
          <Button
            disabled={blocked}
            loading={copy.isPending}
            onClick={() =>
              copy.mutate({ from, to, ...(picked && { ids: picked.entries.map((e) => e.id) }) }, { onSuccess: onClose })
            }
          >
            {n > 0 && !same ? `Copy ${plural(n, "food")}` : "Copy"}
          </Button>
        </SheetAction>
      </div>
    </Sheet>
  );
}
