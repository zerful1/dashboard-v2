import { useState } from "react";
import { doneThisWeek, lastSevenDays, mondayOf, monthGrid, shiftISO, shiftMonth, weekTarget, weekText, type HabitSummary, type TimeOff } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { ScaleBar } from "@/components/ui/ScaleBar";
import { Sheet } from "@/components/ui/Sheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { Spinner } from "@/components/ui/Spinner";
import { useHabitMonth } from "@/hooks/useHabits";
import { cn } from "@/lib/cn";
import { monthLabel, spokenDate, weekdayInitial } from "@/lib/dates";
import { habitBest } from "./habitBest";

interface Props {
  today: string;
  off: readonly TimeOff[];
  onToggle: (id: string, date: string, done: boolean) => void;
}

/** One habit's month, opened from its name. Null is closed. */
export function HabitMonthSheet({ habit, onClose, onEdit, ...rest }: Props & { habit: HabitSummary | null; onClose: () => void; onEdit: () => void }) {
  return (
    <Sheet open={habit !== null} onClose={onClose} title={habit ? [habit.emoji, habit.name].filter(Boolean).join(" ") : ""}>
      {habit && (
        <>
          <HabitMonth key={habit.id} habit={habit} {...rest} />
          <SheetAction>
            <Button variant="ghost" className="ml-2" onClick={onEdit}>
              Edit
            </Button>
          </SheetAction>
        </>
      )}
    </Sheet>
  );
}

/** A streak as a big number over its words. */
function Streak({ count, words, quiet }: { count: number; words: string; quiet?: boolean }) {
  return (
    <p>
      <span className={cn("figure block text-[92px] lg:text-[132px]", quiet && "text-muted")}>{count}</span>{" "}
      <span className="mt-2 block text-muted">{words}</span>
    </p>
  );
}

function HabitMonth({ habit, today, off, onToggle }: Props & { habit: HabitSummary }) {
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
  const week = weekText(habit, today, off);
  const target = habit.per_week === null ? 0 : weekTarget(habit.per_week, habit.recent, today, off);
  const unit = habit.per_week === null ? "day" : "week";
  const best = habitBest(habit, data);
  const arrow = "grid h-11 w-11 place-items-center text-muted hover:text-text disabled:opacity-30";

  return (
    <div>
      {/* A fixed height, so the arrows stay put when the best arrives. */}
      <div className="mt-3 flex min-h-[104px] items-end gap-[34px] lg:mt-1 lg:min-h-[140px]">
        {habit.streak > 0 ? <Streak count={habit.streak} words={`${unit} streak`} /> : <p className="text-muted">No streak yet</p>}
        {best > 0 && <Streak count={best} words="best streak" quiet />}
      </div>
      {week && (
        <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3.5">
          <p className="tnum">{week}</p>
          {target > 0 && <ScaleBar value={doneThisWeek(habit, today)} target={target} over={false} unit={1} label={week} />}
        </div>
      )}

      <div className="mt-6 mb-2 flex items-center">
        <h3 aria-live="polite" className="place mr-auto text-[19px]">{label}</h3>
        <button type="button" aria-label="Previous month" onClick={() => step(-1)} className={arrow}>
          <svg width="10" height="18" viewBox="0 0 10 18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M9 1L1 9l8 8" />
          </svg>
        </button>
        <button type="button" aria-label="Next month" disabled={month >= latest} onClick={() => step(1)} className={arrow}>
          <svg width="10" height="18" viewBox="0 0 10 18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M1 1l8 8-8 8" />
          </svg>
        </button>
      </div>

      {data ? (
        <>
          <div aria-hidden className="-mx-1.5 grid grid-cols-7 pb-1 text-center text-[13px] font-medium text-muted">
            {lastSevenDays(shiftISO(monday, 6)).map((d) => (
              <span key={d}>{weekdayInitial(d)}</span>
            ))}
          </div>
          <div role="group" aria-label={label} className="-mx-1.5 grid grid-cols-7">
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
                  className="relative grid h-[52px] place-items-center disabled:opacity-40 lg:h-[clamp(48px,7.6vh,66px)]"
                >
                  {d === today && <span aria-hidden className="absolute h-[34px] w-[34px] rounded-full border border-accent" />}
                  <span
                    data-part="mark"
                    className={cn(
                      "figure relative grid h-6 w-6 place-items-center rounded-full leading-none",
                      done ? "bg-accent text-[17px] font-semibold text-bg" : "text-[21px]",
                      !done && (d === today ? "text-text" : "text-muted"),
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
        <Problem onRetry={() => void refetch()}>Couldn&apos;t load this month.</Problem>
      ) : (
        <Spinner label="Loading the month" />
      )}
    </div>
  );
}
