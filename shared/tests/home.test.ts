import { describe, it, expect } from "vitest";
import { deriveHome, DEFAULT_SPLIT, nextUp, todaysWorkout, workoutProgress, type SplitConfig } from "../src";
import type { WorkoutSession } from "../src";

// DEFAULT_SPLIT.week is [3,2,1,'rest',5,4,'rest'] Monday-first: Push, Pull, Legs, rest, Upper, Lower, rest.
const session = (date: string, dayType = 3, dayName = "Push"): WorkoutSession => ({
  id: `s-${date}-${dayType}`,
  user_id: "u1",
  date,
  day_type: dayType,
  day_name: dayName,
  notes: null,
  created_at: "",
});

// 2026-08-26 is a Wednesday. Monday of that week is 2026-08-24.
const WED = "2026-08-26";

describe("deriveHome — today", () => {
  it("names the scheduled day", () => {
    const h = deriveHome(DEFAULT_SPLIT, [], WED);
    expect(h.today.label).toBe("Legs"); // Wednesday
    expect(h.today.dayType).toBe(1);
    expect(h.today.isRest).toBe(false);
  });

  it("reports a rest day", () => {
    const h = deriveHome(DEFAULT_SPLIT, [], "2026-08-27"); // Thursday
    expect(h.today.isRest).toBe(true);
    expect(h.today.dayType).toBeNull();
    expect(h.today.label).toBe("Rest day");
  });

  it("is not started when nothing is logged today", () => {
    expect(deriveHome(DEFAULT_SPLIT, [], WED).today.started).toBe(false);
  });

  it("is started once a session exists for today", () => {
    const h = deriveHome(DEFAULT_SPLIT, [session(WED, 1, "Legs")], WED);
    expect(h.today.started).toBe(true);
  });

  it("uses the active split labels, not the defaults", () => {
    const custom: SplitConfig = {
      days: [{ day_type: 1, label: "Leg Day" }],
      week: [1, "rest", 1, "rest", 1, "rest", "rest"],
    };
    expect(deriveHome(custom, [], WED).today.label).toBe("Leg Day");
    expect(deriveHome(custom, [], WED).week.target).toBe(3);
  });
});

describe("deriveHome — week", () => {
  it("counts the split’s training days as the target", () => {
    expect(deriveHome(DEFAULT_SPLIT, [], WED).week.target).toBe(5);
  });

  it("counts distinct days trained inside this Mon–Sun window", () => {
    const h = deriveHome(
      DEFAULT_SPLIT,
      [session("2026-08-26"), session("2026-08-25"), session("2026-08-24")],
      WED,
    );
    expect(h.week.logged).toBe(3);
    // Mon, Tue, Wed
    expect(h.week.days).toEqual([true, true, true, false, false, false, false]);
  });

  it("counts two sessions on one day as one day trained", () => {
    const h = deriveHome(
      DEFAULT_SPLIT,
      [session(WED, 3, "Push"), session(WED, 2, "Pull")],
      WED,
    );
    expect(h.week.logged).toBe(1);
  });

  it("excludes last week’s sessions", () => {
    // 2026-08-23 is the Sunday BEFORE this window — the classic off-by-one.
    const h = deriveHome(DEFAULT_SPLIT, [session("2026-08-23")], WED);
    expect(h.week.logged).toBe(0);
    expect(h.week.days.every((x) => !x)).toBe(true);
  });

  it("includes Monday itself", () => {
    const h = deriveHome(DEFAULT_SPLIT, [session("2026-08-24")], WED);
    expect(h.week.logged).toBe(1);
    expect(h.week.days[0]).toBe(true);
  });

  it("includes the coming Sunday", () => {
    const h = deriveHome(DEFAULT_SPLIT, [session("2026-08-30")], WED);
    expect(h.week.logged).toBe(1);
    expect(h.week.days[6]).toBe(true);
  });

  it("treats Sunday as the END of its week, not the start", () => {
    // Sunday 2026-08-30's Monday is 08-24, not 08-31; getting it wrong drops a Sunday session from its week.
    const h = deriveHome(DEFAULT_SPLIT, [session("2026-08-30")], "2026-08-30");
    expect(h.week.days[6]).toBe(true);
    expect(h.week.logged).toBe(1);
  });
});

describe("deriveHome — last session", () => {
  it("is null before anything is logged", () => {
    expect(deriveHome(DEFAULT_SPLIT, [], WED).lastSession).toBeNull();
  });

  it("takes the head, since sessions arrive newest first", () => {
    const h = deriveHome(
      DEFAULT_SPLIT,
      [session("2026-08-25", 2, "Pull"), session("2026-08-24", 3, "Push")],
      WED,
    );
    expect(h.lastSession?.date).toBe("2026-08-25");
  });

  it("still reports a past session on a rest day", () => {
    const h = deriveHome(DEFAULT_SPLIT, [session("2026-08-26")], "2026-08-27");
    expect(h.today.isRest).toBe(true);
    expect(h.lastSession?.date).toBe("2026-08-26");
  });
});

describe("workoutProgress", () => {
  it("has not started before any set", () => {
    expect(workoutProgress(["Squat", "Lunge"], [])).toEqual({ total: 2, done: 0, sets: 0, cardio: 0, started: false, finished: false });
  });
  it("counts exercises with a set, and every set", () => {
    expect(workoutProgress(["Squat", "Lunge"], ["Squat", "Squat"])).toEqual({ total: 2, done: 1, sets: 2, cardio: 0, started: true, finished: false });
  });
  it("is finished when every listed exercise has a set", () => {
    expect(workoutProgress(["Squat", "Lunge"], ["Lunge", "Squat"]).finished).toBe(true);
  });
  it("counts an exercise that is not on the list, as Gym does, but it finishes nothing", () => {
    expect(workoutProgress(["Squat"], ["Bench Press"])).toEqual({ total: 2, done: 1, sets: 1, cardio: 0, started: true, finished: false });
    expect(workoutProgress(["Squat"], ["Bench Press", "Squat"])).toMatchObject({ total: 2, done: 2, finished: true });
  });
  // An empty list (production's was cleared on 2026-10-03 to refill): any set finishes it.
  it("with an empty list, is finished by any set", () => {
    expect(workoutProgress([], []).finished).toBe(false);
    expect(workoutProgress([], ["Squat"])).toMatchObject({ total: 1, done: 1, finished: true });
  });

  it("counts a cardio-only session as done", () => {
    expect(workoutProgress(["Squat", "Lunge"], [], 1)).toEqual({
      total: 2,
      done: 0,
      sets: 0,
      cardio: 1,
      started: true,
      finished: true,
    });
  });

  it("does not finish a lift that has started, because cardio was logged too", () => {
    expect(workoutProgress(["Squat", "Lunge"], ["Squat"], 1).finished).toBe(false);
  });
});

describe("nextUp", () => {
  const unfinished = { finished: false };
  const finished = { finished: true };
  it("puts the weigh-in first until today has one", () => {
    expect(nextUp({ weighedInToday: false, isRest: false, workout: unfinished })).toBe("weigh-in");
  });
  it("then the workout, until it is finished", () => {
    expect(nextUp({ weighedInToday: true, isRest: false, workout: unfinished })).toBe("workout");
  });
  it("then food", () => {
    expect(nextUp({ weighedInToday: true, isRest: false, workout: finished })).toBe("food");
  });
  it("skips the workout on a rest day", () => {
    expect(nextUp({ weighedInToday: true, isRest: true, workout: null })).toBe("food");
  });
  // A source that failed is unknown, so it never claims the slot.
  it("passes over weigh-ins that failed to load", () => {
    expect(nextUp({ weighedInToday: null, isRest: false, workout: unfinished })).toBe("workout");
  });
  it("passes over a workout that failed to load", () => {
    expect(nextUp({ weighedInToday: true, isRest: false, workout: null })).toBe("food");
  });
});

describe("todaysWorkout", () => {
  const LEGS = { dayType: 1, label: "Legs" };
  const at = (date: string, dayType: number, dayName: string, created: string): WorkoutSession => ({
    ...session(date, dayType, dayName),
    created_at: created,
  });

  it("is the scheduled day when nothing is logged today", () => {
    expect(todaysWorkout(LEGS, [at("2026-08-25", 2, "Pull", "2026-08-25T07:00:00Z")], WED)).toEqual(LEGS);
  });

  it("keeps the scheduled day when it has a session today, even beside a newer one", () => {
    const s = [at(WED, 3, "Push", "2026-08-26T18:00:00Z"), at(WED, 1, "Legs", "2026-08-26T07:00:00Z")];
    expect(todaysWorkout(LEGS, s, WED)).toEqual(LEGS);
  });

  // Gym heads the day with the name it was begun under, so after a rename the two said different things.
  it("keeps the name the day was begun under when the split has since renamed it", () => {
    expect(todaysWorkout({ dayType: 1, label: "Squat day" }, [at(WED, 1, "Legs", "2026-08-26T07:00:00Z")], WED)).toEqual({ dayType: 1, label: "Legs" });
  });

  it("follows a session logged today for another day, under its own name", () => {
    expect(todaysWorkout(LEGS, [at(WED, 3, "Push", "2026-08-26T07:00:00Z")], WED)).toEqual({ dayType: 3, label: "Push" });
  });

  it("takes the newest of several sessions off the plan", () => {
    const s = [at(WED, 3, "Push", "2026-08-26T07:00:00Z"), at(WED, 2, "Pull", "2026-08-26T18:00:00Z")];
    expect(todaysWorkout(LEGS, s, WED)).toEqual({ dayType: 2, label: "Pull" });
  });

  // Twenty minutes on the bike under Legs, then Push: the sets are the workout.
  it("takes one with sets before one with cardio alone, planned or newer", () => {
    const cardio = { ...at(WED, 1, "Legs", "2026-08-26T18:00:00Z"), sets: 0 };
    const push = { ...at(WED, 3, "Push", "2026-08-26T07:00:00Z"), sets: 12 };
    expect(todaysWorkout(LEGS, [cardio, push], WED)).toEqual({ dayType: 3, label: "Push" });
    expect(todaysWorkout(null, [cardio, push], WED)).toEqual({ dayType: 3, label: "Push" });
    expect(todaysWorkout(LEGS, [cardio], WED)).toEqual(LEGS);
  });

  it("shows a session logged on a rest day, and nothing otherwise", () => {
    expect(todaysWorkout(null, [at(WED, 2, "Pull", "2026-08-26T07:00:00Z")], WED)).toEqual({ dayType: 2, label: "Pull" });
    expect(todaysWorkout(null, [], WED)).toBeNull();
  });
});
