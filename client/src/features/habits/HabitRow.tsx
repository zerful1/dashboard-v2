import { ChevronRight } from "lucide-react";
import { streakText, weekdayInitial, weekText, type HabitSummary } from "@dashboard/shared";
import { cn } from "@/lib/cn";

/** A habit with its streak and the 7-day strip; each day toggles, and the name opens its month. */
export function HabitRow({ habit, days, today, locked, onToggle, onOpen }: {
  habit: HabitSummary;
  days: string[];
  today: string;
  /** Not saved yet: no server id to mark days against. */
  locked: boolean;
  onToggle: (date: string, done: boolean) => void;
  onOpen: () => void;
}) {
  const week = weekText(habit, today);
  return (
    <div role="listitem" className="space-y-2 py-3">
      <div className="flex items-center gap-2">
        <button type="button" aria-haspopup="dialog" disabled={locked} onClick={onOpen}
          className="flex min-h-9 min-w-0 flex-1 items-center gap-1 text-left text-sm disabled:opacity-40">
          <span className="truncate">
            {habit.emoji && <span className="mr-1.5">{habit.emoji}</span>}
            {habit.name}
          </span>
          <ChevronRight size={14} aria-hidden className="shrink-0 text-muted" />
        </button>
        {habit.streak > 0 && <span className="shrink-0 text-xs text-muted">{streakText(habit.streak, habit.per_week)}</span>}
      </div>
      {week && <p className="tnum text-xs text-muted">{week}</p>}
      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const done = habit.recent.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-label={`${habit.name} on ${d}`}
              aria-pressed={done}
              disabled={locked}
              onClick={() => onToggle(d, !done)}
              className="flex h-9 items-center justify-center disabled:opacity-40"
            >
              <span
                data-part="mark"
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-medium",
                  done ? "bg-accent text-bg" : "border-[1.5px] border-dim text-muted",
                  // Today, ringed whether ticked or not, so the strip has a "now".
                  d === today && "ring-1 ring-muted ring-offset-2 ring-offset-bg",
                )}
              >
                {weekdayInitial(d)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
