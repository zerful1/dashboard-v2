import { useEffect, useRef, useState } from "react";
import { getTodayDayType, shiftISO, todaysWorkout, toLocalISO, type SplitConfig, type WorkoutSession } from "@dashboard/shared";
import { useRecentSessions } from "@/hooks/useRecentSessions";
import { useYearDays } from "@/hooks/useYearDays";
import { loadState } from "@/lib/loadState";

export interface GymDay {
  dayType: number;
  date: string;
  /** The newest sessions aren't in, so another day than the schedule's may have been begun. */
  isPending: boolean;
  /** An older date's sessions are still on their way, and with them its day. */
  looking: boolean;
  /** The day stays with the date it was picked on. */
  selectDay: (dayType: number) => void;
  /** A date opens as the page does: on what was logged then, else on its own day in the split. */
  selectDate: (date: string) => void;
  /** Both at once, from Home and History: the day stays though the split has dropped it. */
  jumpTo: (dayType: number, date: string) => void;
}

/** Away this long, the page starts over on the new day, so a workout past midnight stays one session. */
const LONG_BREAK_MS = 3 * 60 * 60 * 1000;

/** The date the page opens on: today, or yesterday while a workout begun late last evening is still going. A look at another
 *  page builds this one afresh once the day has changed, and the rest of the workout would go on the new day. */
function opensOn(newest: WorkoutSession | undefined): string {
  const today = toLocalISO();
  if (!newest || newest.date !== shiftISO(today, -1)) return today;
  const begun = new Date(newest.created_at);
  // Begun on its own date: one written down today for yesterday isn't still going.
  return toLocalISO(begun) === newest.date && Date.now() - begun.getTime() < LONG_BREAK_MS ? newest.date : today;
}

/** Which day and date the gym page logs against. */
export function useGymDay(
  split: SplitConfig,
  /** True until the user's real split has loaded: the default's days are real ones, and wrong. */
  splitPending: boolean,
  /** The page's own. */
  today: string,
): GymDay {
  const recent = useRecentSessions();
  const newest = recent.sessions ?? [];
  const [date, setDate] = useState(() => opensOn(newest[0]));
  /** The day held on a date: one picked by hand, or one that had something logged. */
  const [held, setHeld] = useState<Record<string, { dayType: number; stays: boolean }>>({});
  const hold = (on: string, dayType: number, stays: boolean) => setHeld((all) => ({ ...all, [on]: { dayType, stays } }));
  /** False once a date other than today is picked. That date stays put. */
  const onToday = useRef(true);

  // Back from a long break on a new day, start fresh: a date read once at mount logs sets onto yesterday.
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away >= LONG_BREAK_MS && onToday.current) setDate(toLocalISO());
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Those go back about a month. The year's map has the rest, and the device has mostly saved it already.
  const older = date < today && newest.length > 0 && date <= newest.at(-1)!.date;
  const year = useYearDays(today, older);
  const sessions = older ? [...newest, ...(year.data?.sessions ?? [])] : newest;

  const inSplit = (d: number) => split.days.some((x) => x.day_type === d);
  // Of the date being logged, not the clock's: past midnight it is still last night's workout.
  const slot = getTodayDayType(split, date);
  // As on Home, what was logged on a date wins over the schedule: a swapped day is still being done after a restart.
  const logged =
    !splitPending && sessions.some((s) => s.date === date)
      ? todaysWorkout(slot === "rest" ? null : { dayType: slot, label: "" }, sessions, date)!.dayType
      : undefined;
  const mine = held[date];
  // Held from the first sight of it, or deleting its last set would turn the page to another day.
  if (logged !== undefined && !mine) hold(date, logged, true);

  // A picked day the split has dropped would be headed and saved as 'Workout', so it is left.
  const kept = mine && (mine.stays || inSplit(mine.dayType)) ? mine.dayType : undefined;
  // With nothing scheduled or logged, the day trained last before then.
  const before = sessions.find((s) => s.date < date && inSplit(s.day_type))?.day_type;
  const dayType = kept ?? logged ?? (slot === "rest" ? (before ?? split.days[0]?.day_type ?? 1) : slot);

  const goTo = (d: string) => {
    onToday.current = d === toLocalISO();
    setDate(d);
  };
  return {
    dayType,
    date,
    isPending: recent.isPending,
    looking: older && !mine && loadState(year).isPending,
    selectDay: (d) => hold(date, d, false),
    selectDate: goTo,
    jumpTo: (d, on) => {
      hold(on, d, true);
      goTo(on);
    },
  };
}
