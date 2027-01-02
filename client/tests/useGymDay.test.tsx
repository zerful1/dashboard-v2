import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useGymDay } from "../src/hooks/useGymDay";
import { DEFAULT_SPLIT, toLocalISO, type SplitConfig, type WorkoutSession } from "@dashboard/shared";

let recent: WorkoutSession[] | undefined;
let year: WorkoutSession[] | undefined;
const askedForYear = vi.fn();
vi.mock("../src/hooks/useRecentSessions", () => ({ useRecentSessions: () => ({ sessions: recent, isPending: !recent }) }));
vi.mock("../src/hooks/useYearDays", () => ({
  useYearDays: (_today: string, asked: boolean) => {
    askedForYear(asked);
    return asked && year ? { data: { sessions: year }, isPending: false } : { isPending: true };
  },
}));

function useDay(split: SplitConfig, splitPending: boolean, sessions: WorkoutSession[] | undefined) {
  recent = sessions;
  return useGymDay(split, splitPending, toLocalISO());
}

// DEFAULT_SPLIT week is Monday-first: [3, 2, 1, 'rest', 5, 4, 'rest'] (Push, Pull, Legs, rest, Upper, Lower.
const A_WEDNESDAY = new Date(2026, 7, 12); // 12 Aug 2026
const A_THURSDAY = new Date(2026, 7, 13); // rest day

/** One session: the last one, or one of today's. */
const trained = (day_type: number, date = "2026-08-10"): WorkoutSession[] => [
  { id: `s-${date}-${day_type}`, user_id: "u1", date, day_type, day_name: "Any", notes: null, created_at: `${date}T10:00:00Z` },
];
const NONE: WorkoutSession[] = [];
const [LAST_4, LAST_5] = [trained(4), trained(5)];

afterEach(() => {
  vi.useRealTimers();
  askedForYear.mockClear();
  year = undefined;
});

function freeze(d: Date) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(d);
}

describe("useGymDay", () => {
  it("selects today's rotation slot on a training day", () => {
    freeze(A_WEDNESDAY);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, NONE));
    expect(result.current.dayType).toBe(1); // Wednesday = Legs
  });

  it("falls back to the last logged day on a rest day", () => {
    freeze(A_THURSDAY);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, LAST_5));
    expect(result.current.dayType).toBe(5);
  });

  it("does not sit on a stale default while the fallback is still loading", () => {
    freeze(A_THURSDAY);
    // undefined = query in flight; something must render.
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: undefined as WorkoutSession[] | undefined },
    });
    expect(result.current.dayType).toBe(1); // split.days[0]

    rerender({ last: trained(4) });
    expect(result.current.dayType).toBe(4);
  });

  it("a user choice survives a later fallback resolving", () => {
    // v1's bug: the slow query overwrote a deliberate selection.
    freeze(A_THURSDAY);
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: undefined as WorkoutSession[] | undefined },
    });

    act(() => result.current.selectDay(2));
    expect(result.current.dayType).toBe(2);

    rerender({ last: trained(5) });
    expect(result.current.dayType).toBe(2);
  });

  it("a user choice survives the split query landing", () => {
    freeze(A_WEDNESDAY);
    const { result, rerender } = renderHook(({ split }) => useDay(split, false, NONE), {
      initialProps: { split: DEFAULT_SPLIT },
    });

    act(() => result.current.selectDay(5));

    const custom = { ...DEFAULT_SPLIT, days: [...DEFAULT_SPLIT.days] };
    rerender({ split: custom });
    expect(result.current.dayType).toBe(5);
  });

  it("jumpTo sets both and locks out the fallback", () => {
    freeze(A_THURSDAY);
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: undefined as WorkoutSession[] | undefined },
    });

    act(() => result.current.jumpTo(3, "2026-05-20"));
    expect(result.current.dayType).toBe(3);
    expect(result.current.date).toBe("2026-05-20");

    rerender({ last: trained(1) });
    expect(result.current.dayType).toBe(3);
  });

  it("defaults the date to today as a string", () => {
    freeze(A_WEDNESDAY);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, NONE));
    expect(result.current.date).toBe("2026-08-12");
    expect(typeof result.current.date).toBe("string");
  });

  it("is still waiting until the newest sessions are in", () => {
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: undefined as WorkoutSession[] | undefined },
    });
    expect(result.current.isPending).toBe(true);
    rerender({ last: NONE });
    expect(result.current.isPending).toBe(false);
  });

  it("does not latch the rest-day fallback before the split has loaded", () => {
    // 2026-09-17 is a Thursday: rest in DEFAULT_SPLIT but training in the custom split.
    freeze(new Date(2026, 8, 17));

    const custom: SplitConfig = {
      days: [{ day_type: 2, label: "Pull" }],
      week: ["rest", "rest", "rest", 2, "rest", "rest", "rest"],
    };

    const { result, rerender } = renderHook(
      ({ split, pending }) => useDay(split, pending, LAST_4),
      { initialProps: { split: DEFAULT_SPLIT, pending: true } },
    );

    // The sessions (4) arrived first. Before the fix this latched dayType to 4.
    rerender({ split: custom, pending: false });

    expect(result.current.dayType).toBe(2);
  });

  it("goes by the split again once it gives a rest day a workout", () => {
    freeze(A_THURSDAY);
    const { result, rerender } = renderHook(({ split }) => useDay(split, false, LAST_5), {
      initialProps: { split: DEFAULT_SPLIT },
    });
    expect(result.current.dayType).toBe(5);

    const thursdayIsLegs = { ...DEFAULT_SPLIT, week: [3, 2, 1, 1, 5, 4, "rest"] };
    rerender({ split: thursdayIsLegs as never });
    expect(result.current.dayType).toBe(1);
  });
});

// Home named the day begun and Gym the scheduled one, with nothing done on it.
describe("useGymDay with a workout begun today", () => {
  const TODAY = "2026-08-12"; // a Wednesday: Legs (1)

  it("opens on the day begun, not the schedule's", () => {
    freeze(A_WEDNESDAY);
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: undefined as WorkoutSession[] | undefined },
    });
    expect(result.current.dayType).toBe(1);
    rerender({ last: trained(5, TODAY) });
    expect(result.current).toMatchObject({ dayType: 5, date: TODAY });
  });

  it("opens on it on a rest day too, over the day trained last", () => {
    freeze(A_THURSDAY);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, trained(4, "2026-08-13")));
    expect(result.current.dayType).toBe(4);
  });

  it("keeps to the schedule once that day is begun as well, or when only another day's was", () => {
    freeze(A_WEDNESDAY);
    const both = [...trained(5, TODAY), ...trained(1, TODAY)];
    expect(renderHook(() => useDay(DEFAULT_SPLIT, false, both)).result.current.dayType).toBe(1);
    const yesterday = trained(5, "2026-08-11");
    expect(renderHook(() => useDay(DEFAULT_SPLIT, false, yesterday)).result.current.dayType).toBe(1);
  });

  it("leaves a day you picked alone when the sessions come in", () => {
    freeze(A_WEDNESDAY);
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: undefined as WorkoutSession[] | undefined },
    });
    act(() => result.current.selectDay(2));
    rerender({ last: trained(5, TODAY) });
    expect(result.current.dayType).toBe(2);
  });

  it("stays on it when its last set is deleted, which takes the session too", () => {
    freeze(A_WEDNESDAY);
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: trained(5, TODAY) },
    });
    rerender({ last: NONE });
    expect(result.current.dayType).toBe(5);
  });
});

// It kept the day that was showing: a set for Friday was saved as Saturday's workout, and one already logged read 0 of 5.
describe("useGymDay on a date you pick", () => {
  const [MONDAY, THURSDAY] = ["2026-08-03", "2026-08-06"]; // Push (3), and a rest day

  it("opens on that date's own day in the split", () => {
    freeze(A_WEDNESDAY);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, NONE));
    act(() => result.current.selectDate(MONDAY));
    expect(result.current).toMatchObject({ date: MONDAY, dayType: 3 });
  });

  it("opens on what was logged then, though the split has another day for it or has dropped it", () => {
    freeze(A_WEDNESDAY);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, [...LAST_4, ...trained(4, THURSDAY), ...trained(9, MONDAY)]));
    act(() => result.current.selectDate(THURSDAY));
    expect(result.current.dayType).toBe(4);
    act(() => result.current.selectDate(MONDAY));
    expect(result.current.dayType).toBe(9);
  });

  it("opens an empty rest day on the day trained last before it", () => {
    freeze(A_WEDNESDAY);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, [...LAST_5, ...trained(2, "2026-08-04"), ...trained(3, MONDAY)]));
    act(() => result.current.selectDate(THURSDAY));
    expect(result.current.dayType).toBe(2);
  });

  it("leaves a day you picked with the date you picked it on", () => {
    freeze(A_WEDNESDAY);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, NONE));
    act(() => result.current.selectDay(2));
    act(() => result.current.selectDate(MONDAY));
    expect(result.current.dayType).toBe(3);
    act(() => result.current.selectDate("2026-08-12"));
    expect(result.current.dayType).toBe(2);
  });

  it("looks for an older date in the year's map, and for no other", () => {
    freeze(A_WEDNESDAY);
    const { result, rerender } = renderHook(() => useDay(DEFAULT_SPLIT, false, LAST_5));
    act(() => result.current.selectDate("2026-08-11"));
    expect(askedForYear).not.toHaveBeenCalledWith(true);

    act(() => result.current.selectDate("2026-06-03")); // a Wednesday
    expect(askedForYear).toHaveBeenLastCalledWith(true);
    expect(result.current).toMatchObject({ dayType: 1, looking: true });
    year = trained(4, "2026-06-03");
    rerender();
    expect(result.current).toMatchObject({ dayType: 4, looking: false });
  });

  it("leaves the map alone on the first day anything is logged", () => {
    freeze(A_WEDNESDAY);
    renderHook(() => useDay(DEFAULT_SPLIT, false, trained(1, "2026-08-12")));
    expect(askedForYear).not.toHaveBeenCalledWith(true);
  });
});

describe("useGymDay when a day has left the split", () => {
  const without = (dayType: number): SplitConfig => ({
    days: DEFAULT_SPLIT.days.filter((d) => d.day_type !== dayType),
    week: DEFAULT_SPLIT.week.map((w) => (w === dayType ? "rest" : w)),
  });

  it("still opens on one begun today, as Home does", () => {
    freeze(A_WEDNESDAY);
    const split = without(5);
    const begun = trained(5, "2026-08-12");
    expect(renderHook(() => useDay(split, false, begun)).result.current.dayType).toBe(5);
  });

  it("does not open a rest day on a removed last-logged day", () => {
    freeze(A_THURSDAY);
    const split = without(5);
    const { result } = renderHook(() => useDay(split, false, LAST_5));
    expect(result.current.dayType).toBe(split.days[0]!.day_type);
  });

  it("moves off a picked day once the split drops it", () => {
    freeze(A_WEDNESDAY);
    const { result, rerender } = renderHook(({ split }) => useDay(split, false, NONE), {
      initialProps: { split: DEFAULT_SPLIT },
    });
    act(() => result.current.selectDay(5));
    rerender({ split: without(5) });
    expect(result.current.dayType).toBe(1); // today's slot is rest or Legs; days[0] otherwise
  });

  it("moves off the latched rest-day fallback once the split drops it", () => {
    freeze(A_THURSDAY);
    const { result, rerender } = renderHook(({ split }) => useDay(split, false, LAST_5), {
      initialProps: { split: DEFAULT_SPLIT },
    });
    rerender({ split: without(5) });
    expect(result.current.dayType).toBe(without(5).days[0]!.day_type);
  });

  it("still opens an old session on a removed day, until the date moves on", () => {
    freeze(A_WEDNESDAY);
    const split = without(5);
    const { result } = renderHook(() => useDay(split, false, NONE));
    act(() => result.current.jumpTo(5, "2026-05-20"));
    expect(result.current.dayType).toBe(5);
    act(() => result.current.selectDate("2026-08-05"));
    expect(result.current.dayType).not.toBe(5);
  });
});

// A page left on Gym overnight logged the next session onto yesterday; only a long break moves it on.
describe("useGymDay across midnight", () => {
  const A_MONDAY_NIGHT = new Date(2026, 7, 10, 22, 0); // Push (3)

  /** jsdom is always "visible"; this is the phone locking and unlocking. */
  function setVisibility(state: "hidden" | "visible") {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }

  afterEach(() => {
    delete (document as { visibilityState?: unknown }).visibilityState;
  });

  it("comes back to a new day after a long break, on that day's slot", () => {
    freeze(A_MONDAY_NIGHT);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, NONE));
    act(() => result.current.selectDay(5)); // swapped Monday for Upper
    setVisibility("hidden");
    vi.setSystemTime(new Date(2026, 7, 11, 18, 0));
    setVisibility("visible");
    expect(result.current.date).toBe("2026-08-11");
    expect(result.current.dayType).toBe(2); // Tuesday = Pull, as a fresh open would
  });

  it("keeps the session's day through a short break across midnight", () => {
    freeze(new Date(2026, 7, 10, 23, 50));
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, NONE));
    setVisibility("hidden");
    vi.setSystemTime(new Date(2026, 7, 11, 0, 20));
    setVisibility("visible");
    expect(result.current.date).toBe("2026-08-10");
    expect(result.current.dayType).toBe(3);
  });

  // Another page and back past midnight builds this one afresh, and the rest of the workout went on the new day.
  it("opens on last night's workout while it is still going, and only then", () => {
    const lateMonday = (begun: Date): WorkoutSession[] => [{ ...trained(5)[0]!, created_at: begun.toISOString() }];
    const opened = (sessions: WorkoutSession[]) => {
      const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, sessions));
      return [result.current.date, result.current.dayType];
    };
    freeze(new Date(2026, 7, 11, 0, 20));
    expect(opened(lateMonday(new Date(2026, 7, 10, 22, 45)))).toEqual(["2026-08-10", 5]);
    // Over for hours, or written down after midnight for the day before.
    expect(opened(lateMonday(new Date(2026, 7, 10, 18, 0)))).toEqual(["2026-08-11", 2]);
    expect(opened(lateMonday(new Date(2026, 7, 11, 0, 10)))).toEqual(["2026-08-11", 2]);
  });

  // The day was read off the clock and the date wasn't, so the next answer put Tuesday's exercises under Monday's date.
  it("keeps the day it is logging when the answers come again past midnight", () => {
    freeze(new Date(2026, 7, 10, 23, 50));
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: undefined as WorkoutSession[] | undefined },
    });
    vi.setSystemTime(new Date(2026, 7, 11, 0, 5));
    rerender({ last: trained(5, "2026-08-08") });
    expect([result.current.date, result.current.dayType]).toEqual(["2026-08-10", 3]);
  });

  it("leaves a date you picked where it is", () => {
    freeze(A_MONDAY_NIGHT);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, NONE));
    act(() => result.current.selectDate("2026-08-05"));
    setVisibility("hidden");
    vi.setSystemTime(new Date(2026, 7, 11, 18, 0));
    setVisibility("visible");
    expect(result.current.date).toBe("2026-08-05");
  });

  // History's "Edit in log" on a past date goes through jumpTo.
  it("leaves a past day History sent you to where it is", () => {
    freeze(A_MONDAY_NIGHT);
    const { result } = renderHook(() => useDay(DEFAULT_SPLIT, false, NONE));
    act(() => result.current.jumpTo(1, "2026-08-05"));
    setVisibility("hidden");
    vi.setSystemTime(new Date(2026, 7, 11, 18, 0));
    setVisibility("visible");
    expect(result.current.date).toBe("2026-08-05");
  });

  it("keeps a day you picked after a long break on the same day", () => {
    freeze(new Date(2026, 7, 10, 9, 0));
    const { result, rerender } = renderHook(({ last }) => useDay(DEFAULT_SPLIT, false, last), {
      initialProps: { last: NONE },
    });
    act(() => result.current.selectDay(5));
    setVisibility("hidden");
    vi.setSystemTime(new Date(2026, 7, 10, 18, 0));
    setVisibility("visible");
    rerender({ last: trained(4) }); // a refetch landing afterwards must not pull it back
    expect(result.current.dayType).toBe(5);
  });
});
