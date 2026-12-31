import { useState } from "react";
import { doneThisWeek, shiftISO, streakText, weekdayInitial, weekTarget, weekText, type HabitMonth, type HabitSummary, type TimeOff } from "@dashboard/shared";
import { ScaleBar } from "@/components/ui/ScaleBar";
import { Tick } from "@/components/ui/Tick";
import { useHabitMonth } from "@/hooks/useHabits";
import { alongRow } from "@/lib/arrows";
import { cn } from "@/lib/cn";
import { spokenDate } from "@/lib/dates";
import { habitBest } from "./habitBest";

/** A desktop row's two columns, shared with the dates above the roads. */
export const DESK = "grid grid-cols-[clamp(300px,27vw,430px)_minmax(0,1fr)] gap-x-[clamp(28px,3vw,56px)]";

/** A desktop row's streak, in step with the window, so a taller one never holds fewer habits. Names start where two digits end. */
const STREAK = "[--streak:clamp(104px,min(15vh,12vw),184px)] [--name:calc(var(--streak)*.9+18px)]";

/** A row whose road runs down the month: its days are asked for here, one habit at a time. */
export function MonthHabitRow(props: Omit<Parameters<typeof HabitRow>[0], "wide" | "month">) {
  const { habit, today, locked } = props;
  const { data } = useHabitMonth(habit.id, today.slice(0, 7), today, !locked);
  return <HabitRow {...props} wide month={data} />;
}

/** A habit as its streak and a road of days; each day toggles, and the name opens its month. */
export function HabitRow({ habit, days, today, locked, wide = false, month, off = [], onToggle, onOpen }: {
  habit: HabitSummary;
  /** Up to today, or past it: days still to come are small dots. */
  days: string[];
  today: string;
  /** Not saved yet: no server id to mark days against. */
  locked: boolean;
  wide?: boolean;
  /** This month's days, once loaded. Only the last seven come with the habit. */
  month?: HabitMonth;
  /** Lowers a weekly habit's target. */
  off?: readonly TimeOff[];
  onToggle: (date: string, done: boolean) => void;
  onOpen: () => void;
}) {
  const week = weekText(habit, today, off);
  const target = weekTarget(habit, today, off);
  const streak = habit.streak > 0 ? streakText(habit.streak, habit.per_week) : null;
  const best = habitBest(habit, month);
  const isDone = (d: string) => habit.recent.includes(d) || !!month?.days.includes(d);
  // An older day says nothing until the month is in: empty would read as missed.
  const known = (d: string) => d <= today && (d >= shiftISO(today, -6) || !!month);
  const long = days.length > 7;
  /** The day Tab stops at: the last one it was on, else the newest. A month is 31 presses otherwise, for every habit. */
  const [stop, setStop] = useState("");
  const first = stop && days.includes(stop) && known(stop) ? stop : days.filter(known).at(-1);
  const noteId = `habit-streak-${habit.id}`;
  const name = [habit.emoji, habit.name].filter(Boolean).join(" ");

  const open = (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={name}
      aria-describedby={streak ? noteId : undefined}
      disabled={locked}
      onClick={onOpen}
      className={cn(
        "group grid w-full items-end gap-x-3.5 text-left disabled:opacity-40",
        wide
          ? "grid-cols-[minmax(calc(var(--name)-18px),auto)_minmax(0,1fr)] gap-x-[18px]"
          : "min-h-[78px] grid-cols-[minmax(74px,auto)_minmax(0,1fr)]",
      )}
    >
      {/* Said by the words beside it. */}
      <span
        aria-hidden="true"
        className={cn(
          "figure -ml-1.5 pr-[.05em] font-[250]",
          !wide
            ? "text-[98px]"
            : habit.streak < 100
              ? "text-[length:var(--streak)]"
              : "text-[length:calc(var(--streak)*.68)]",
          habit.streak === 0 && "text-muted",
        )}
      >
        {habit.streak}
      </span>
      <span className={cn("min-w-0 [overflow-wrap:anywhere]", wide && "pb-1.5 short:pb-1")}>
        <span className={cn("block leading-[1.18] group-hover:underline group-hover:underline-offset-4", wide ? "text-[21px] font-extrabold font-stretch-[115%]" : "text-lg font-bold font-stretch-[112%]")}>
          {name}
        </span>
        {streak && (
          <span id={noteId} className={cn("block text-muted", wide && "mt-1.5 short:mt-0.5")}>
            {streak}
          </span>
        )}
        {wide && best > habit.streak && <span className="tnum block text-muted">best {best}</span>}
      </span>
    </button>
  );

  // More than asked is no warning here.
  const bar = target > 0 && (
    <ScaleBar value={doneThisWeek(habit, today)} target={target} over={false} unit={1} label={week!} />
  );

  const road = (
    <div
      role="toolbar"
      aria-label={`Days of ${habit.name}`}
      onKeyDown={(e) => alongRow(e, "button")}
      className={cn("grid", !wide && "-mx-[5px] mt-2 grid-cols-[repeat(6,minmax(36px,1fr))_minmax(44px,1.3fr)]")}
      style={wide ? { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` } : undefined}
    >
      {days.map((d, i) => {
        const done = isDone(d);
        const now = d === today;
        const before = done && i > 0 && isDone(days[i - 1]!);
        const after = done && i < days.length - 1 && isDone(days[i + 1]!);
        const line = wide ? "top-1/2 -mt-[2px] h-[4px]" : "top-[19.5px] h-[3px]";
        const under = (
          <span aria-hidden="true" className={cn("absolute h-px bg-dim", wide ? "top-1/2" : "top-[21px]", i === 0 ? "left-1/2" : "left-0", i === days.length - 1 ? "right-1/2" : "right-0")} />
        );
        if (!known(d)) {
          return (
            <span key={d} aria-hidden="true" className="relative grid h-[64px] place-items-center">
              {under}
              <span className="relative size-[4px] rounded-full bg-dim" />
            </span>
          );
        }
        return (
          <button
            key={d}
            type="button"
            aria-label={`${habit.name}, ${spokenDate(d)}`}
            aria-pressed={done}
            disabled={locked}
            tabIndex={d === first ? 0 : -1}
            onFocus={() => setStop(d)}
            onClick={() => onToggle(d, !done)}
            className={cn("group relative flex flex-col items-center disabled:opacity-40", wide ? "h-[64px] justify-center" : "h-[60px] pt-[9px]")}
          >
            {under}
            {before && <span data-road="in" aria-hidden="true" className={cn("absolute right-1/2 left-0 bg-accent", line)} />}
            {after && <span data-road="out" aria-hidden="true" className={cn("absolute right-0 left-1/2 bg-accent", line)} />}
            <Tick
              done={done}
              className={cn(
                // In px like the rest of the road, or a larger text size runs the circles together.
                long ? "size-[20px]" : "size-[24px]",
                "z-[1] transition-[color,background-color,transform] group-hover:border-accent group-active:scale-75",
                done && !now && "group-hover:outline-1 group-hover:outline-offset-[3px] group-hover:outline-muted group-hover:outline-solid",
                now && "border-accent outline-1 outline-offset-[3px] outline-dim outline-solid",
              )}
            />
            {!wide && (
              <span aria-hidden="true" className={cn("absolute bottom-0 text-[13px]", now ? "font-bold text-text" : "text-muted")}>
                {now ? "Today" : weekdayInitial(d)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  if (wide) {
    return (
      // The scroll margin keeps a focused day or name clear of the dates stuck above.
      <div
        role="listitem"
        className={cn(DESK, STREAK, "min-h-[16vh] items-center py-1 short:min-h-0 [&_button]:scroll-mt-[56px]")}
      >
        <div>
          {open}
          {week && (
            <div className="mt-1 ml-(--name) grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3.5">
              <p className="tnum">{week}</p>
              {bar}
            </div>
          )}
        </div>
        {road}
      </div>
    );
  }
  return (
    <div role="listitem" className="pb-6">
      {open}
      {week && (
        <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3.5">
          <p className="tnum">{week}</p>
          {bar}
        </div>
      )}
      {road}
    </div>
  );
}
