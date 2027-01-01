import { doneThisWeek, streakText, weekTarget, weekText, type HabitSummary, type TimeOff } from "@dashboard/shared";
import { isUnsaved, useHabits } from "@/hooks/useHabits";
import { useTimeOff } from "@/hooks/useTimeOff";
import { Problem } from "@/components/ui/Problem";
import { Tick } from "@/components/ui/Tick";
import { Node } from "@/features/home/Node";
import { cn } from "@/lib/cn";

/** A weekly habit shows its count until the week is met, then its streak: there isn't room for both. */
function note(h: HabitSummary, today: string, off: readonly TimeOff[]): string {
  if (h.per_week !== null) {
    const target = weekTarget(h, today, off);
    if (target === 0 || doneThisWeek(h, today) < target) return weekText(h, today, off) ?? "";
  }
  return h.streak > 0 ? streakText(h.streak, h.per_week) : "";
}

/** Even rows on a desktop: three beside one left over looks like a mistake. */
const across = (n: number) => (n === 4 ? "grid-cols-2 @2xl:grid-cols-4" : n > 6 ? "grid-cols-3 @2xl:grid-cols-4" : "grid-cols-3");

/** Today's habits on Home: one tap each, anywhere on the row. */
export function TodayHabitsCard({ wide = false }: { wide?: boolean }) {
  const { habits, today, isPending, isError, hasData, refetch, setDone } = useHabits();
  const { timeOff, isPending: offPending } = useTimeOff();

  // Nothing until the answer is in (CLAUDE.md: isPending, not isLoading).
  if (isPending) return null;
  if (isError && !hasData) {
    return (
      <div data-item="habits" className="relative">
        <Problem onRetry={() => void refetch()}>Couldn&apos;t load your habits</Problem>
      </div>
    );
  }
  // Someone who doesn't keep habits never sees them.
  if (habits.length === 0) return null;

  return (
    <section data-item="habits" data-glide="habits" aria-label="Today's habits" className={wide ? "@container min-w-0" : "relative pl-[62px]"}>
      {!wide && (
        <span data-fan className="absolute top-1/2 left-[23.5px]">
          <Node state="joint" />
        </span>
      )}
      <ul className={wide ? cn("grid gap-x-[clamp(20px,2.2vw,44px)]", across(habits.length)) : undefined}>
        {habits.map((h) => {
          const done = h.recent.includes(today);
          // A weekly target waits for time off; the tick itself doesn't.
          const words = offPending && h.per_week !== null ? "" : note(h, today, timeOff);
          return (
            <li key={h.id}>
              <button
                type="button"
                aria-label={h.name}
                aria-describedby={words ? `habit-note-${h.id}` : undefined}
                aria-pressed={done}
                disabled={isUnsaved(h)}
                onClick={() => setDone.mutate({ id: h.id, date: today, done: !done })}
                className="group flex min-h-[50px] w-full items-center gap-3.5 text-left leading-tight disabled:opacity-40 lg:min-h-16 lg:gap-4 short:min-h-12 low:min-h-10"
              >
                <Tick done={done} data-leaf className="group-hover:border-accent" />
                <span className="min-w-0 flex-1 py-1.5 [overflow-wrap:anywhere] short:py-0.5 low:py-0">
                  <span className="font-semibold">
                    {h.emoji && <span className="mr-1.5">{h.emoji}</span>}
                    {h.name}
                  </span>
                  {words && (
                    <span id={`habit-note-${h.id}`} className="block text-sm text-muted lg:text-[0.9375rem]">
                      {words}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
