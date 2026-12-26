import { useEffect, useRef, useState } from "react";
import { getDayName, getTodayDayType, todaysWorkout, toLocalISO, type SplitConfig, type WorkoutSession } from "@dashboard/shared";

export interface GymDay {
  dayType: number;
  date: string;
  selectDay: (dayType: number) => void;
  selectDate: (date: string) => void;
  /** History → Log hand-off: set both at once and lock out the fallback. */
  jumpTo: (dayType: number, date: string) => void;
}

/** Away this long, the page starts over on the new day, so a workout past midnight stays one session. */
const LONG_BREAK_MS = 3 * 60 * 60 * 1000;

function initialDay(split: SplitConfig, date: string): number {
  const t = getTodayDayType(split, date);
  return t === "rest" ? (split.days[0]?.day_type ?? 1) : t;
}

/** Which day/date the gym page logs against: what was begun today, else today's slot, until the user picks; then never overridden. */
export function useGymDay(
  split: SplitConfig,
  /** True until the user's real split has loaded. */
  splitPending: boolean,
  /** Newest first; undefined until they are in. */
  sessions: readonly WorkoutSession[] | undefined,
): GymDay {
  const [date, setDate] = useState(() => toLocalISO());
  const [dayType, setDayType] = useState(() => initialDay(split, date));

  /** Latches once the user expresses intent; a ref so it doesn't re-render and the effect reads it the same tick. */
  const userHasChosen = useRef(false);
  /** False once a date other than today is picked. That date stays put. */
  const onToday = useRef(true);
  /** A day opened on purpose, as from History: it stays for that date though the split has dropped it. */
  const opened = useRef<{ dayType: number; date: string } | null>(null);
  const shownDate = useRef(date);
  useEffect(() => {
    shownDate.current = date;
  }, [date]);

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
      const today = toLocalISO();
      if (away < LONG_BREAK_MS || !onToday.current || today === shownDate.current) return;
      // Unlatched only when the date really moves, since the effect below re-decides the day on that change.
      userHasChosen.current = false;
      setDate(today);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    // Decide nothing from DEFAULT_SPLIT: an early rest-day verdict latches the fallback for good.
    if (splitPending) return;

    const inSplit = (d: number) => split.days.some((x) => x.day_type === d);
    // A removed day would be headed and saved as 'Workout', so even a picked one is left.
    const leaveRemoved = () =>
      setDayType((d) => (inSplit(d) || (opened.current?.dayType === d && opened.current.date === date) ? d : initialDay(split, date)));
    if (userHasChosen.current) {
      leaveRemoved();
      return;
    }

    // Of the date being logged, not the clock's: past midnight it is still last night's workout.
    const slot = getTodayDayType(split, date);
    // As on Home, a workout begun today wins over the schedule: a swapped day is still being done after a restart.
    const today = todaysWorkout(
      slot === "rest" ? null : { dayType: slot, label: getDayName(split, slot) },
      (sessions ?? []).filter((s) => inSplit(s.day_type)),
      date,
    );
    const lastTrained = sessions?.[0]?.day_type;
    if (today) {
      setDayType(today.dayType);
    } else if (lastTrained !== undefined && inSplit(lastTrained)) {
      // Rest day: show the last day trained; latch so a later split refetch cannot pull it back.
      setDayType(lastTrained);
      userHasChosen.current = true;
    } else {
      leaveRemoved();
    }
  }, [split, splitPending, sessions, date]);

  const selectDay = (d: number) => {
    userHasChosen.current = true;
    setDayType(d);
  };
  const selectDate = (d: string) => {
    userHasChosen.current = true;
    onToday.current = d === toLocalISO();
    setDate(d);
  };
  const jumpTo = (d: number, dt: string) => {
    userHasChosen.current = true;
    onToday.current = dt === toLocalISO();
    opened.current = { dayType: d, date: dt };
    setDayType(d);
    setDate(dt);
  };

  return { dayType, date, selectDay, selectDate, jumpTo };
}
