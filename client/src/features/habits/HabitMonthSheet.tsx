import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { lastSevenDays, mondayOf, monthGrid, shiftISO, shiftMonth, streakText, weekText, type HabitSummary } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { useHabitMonth } from "@/hooks/useHabits";
import { cn } from "@/lib/cn";
import { monthLabel, spokenDate, weekdayInitial } from "@/lib/dates";

interface Props {
  today: string;
  onToggle: (id: string, date: string, done: boolean) => void;
}

/** One habit's month, opened from its name. Null is closed. */
export function HabitMonthSheet({ habit, onClose, ...rest }: Props & { habit: HabitSummary | null; onClose: () => void }) {
  return (
    <Sheet open={habit !== null} onClose={onClose} title={habit ? [habit.emoji, habit.name].filter(Boolean).join(" ") : ""}>
      {habit && <HabitMonth key={habit.id} habit={habit} {...rest} />}
    </Sheet>
  );
}

function HabitMonth({ habit, today, onToggle }: Props & { habit: HabitSummary }) {
  // Only a month stepped back to is state, so an open sheet follows the clock into a new month.
  const [picked, setPicked] = useState<string | null>(null);
  const latest = today.slice(0, 7);
  const month = picked ?? latest;
  const step = (by: number) => {
    const to = shiftMonth(month, by);
    setPicked(to >= latest ? null : to);
  };
  const { data, isError, isPaused, refetch } = useHabitMonth(habit.id, month, today);
  const { blanks, days } = monthGrid(month);
  const monday = mondayOf(today);
  const label = monthLabel(`${month}-01`, today);
  const week = weekText(habit, today);
  // At least the current one: a tick just made is in the streak before the refetch brings the best. Left out while
  // it still counts the way the habit did before an edit: 30 days are not 30 weeks.
  const best = data && data.per_week === habit.per_week ? Math.max(data.best, habit.streak) : 0;
  const arrow = "flex h-9 w-9 items-center justify-center rounded-full text-muted hover:text-text disabled:opacity-30";

  return (
    // Scrolls on a phone held sideways, where the arrows would sit off the top.
    <div className="max-h-[70vh] space-y-3 overflow-y-auto">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => step(-1)} className={arrow}>
          <ChevronLeft size={18} aria-hidden />
        </button>
        <span aria-live="polite" className="tnum text-sm">{label}</span>
        <button type="button" aria-label="Next month" disabled={month >= latest} onClick={() => step(1)} className={arrow}>
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>

      {/* Tall enough for six weeks, so the arrows stay put from month to month. */}
      <div className="min-h-[17rem]">
        {data ? (
          <>
            <div aria-hidden className="grid grid-cols-7 pb-1 text-center text-xs text-muted">
              {lastSevenDays(shiftISO(monday, 6)).map((d) => (
                <span key={d}>{weekdayInitial(d)}</span>
              ))}
            </div>
            <div role="group" aria-label={label} className="grid grid-cols-7">
              {days.map((d, i) => {
                const done = data.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-label={spokenDate(d)}
                    aria-pressed={done}
                    aria-current={d === today ? "date" : undefined}
                    disabled={d > today}
                    onClick={() => onToggle(habit.id, d, !done)}
                    style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}
                    className="flex h-10 items-center justify-center disabled:opacity-40"
                  >
                    <span
                      data-part="mark"
                      className={cn(
                        "tnum flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-medium",
                        done ? "bg-accent text-bg" : "text-muted",
                        // A day still to come has no ring: there is nothing to tick yet.
                        !done && d <= today && "border-[1.5px] border-dim",
                        d === today && "ring-1 ring-muted ring-offset-2 ring-offset-surface",
                      )}
                    >
                      {Number(d.slice(8))}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : isError || isPaused ? (
          // Paused is offline with this month never opened: a spinner would never end.
          <div>
            <p className="text-sm text-negative">Couldn&apos;t load this month.</p>
            <Button variant="ghost" className="mt-2" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <Spinner label="Loading the month" />
        )}
      </div>

      {data && (
        <p className="tnum text-xs text-muted">
          {[
            week,
            habit.streak > 0 ? streakText(habit.streak, habit.per_week) : "No streak yet",
            best > 0 ? `Best ${streakText(best, habit.per_week)}` : null,
          ].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
}
