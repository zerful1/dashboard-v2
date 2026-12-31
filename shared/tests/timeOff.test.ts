import { describe, it, expect } from "vitest";
import { bestStreak, DEFAULT_SPLIT, emptyDaysOff, habitStreak, plannedDays, trainingGrid, weeklyReview, type ReviewInputs } from "../src";

// 2026-12-23 is a Wednesday; its week starts on the 21st.
const TODAY = "2026-12-23";
const off = (start_date: string, end_date = start_date) => ({ start_date, end_date });
const dates = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `2026-12-${String(from + i).padStart(2, "0")}`);

describe("time off and a daily streak", () => {
  const holiday = [off("2026-12-15", "2026-12-20")];
  const done = [...dates(10, 14), ...dates(21, 22)];

  it("joins the days either side, and does not count the days off", () => {
    expect(habitStreak(done, null, TODAY)).toBe(2);
    expect(habitStreak(done, null, TODAY, holiday)).toBe(7);
    expect(bestStreak(done, null, TODAY)).toBe(5);
    expect(bestStreak(done, null, TODAY, holiday)).toBe(7);
  });

  it("still counts a day off that was done", () => {
    expect(habitStreak([...done, "2026-12-17"], null, TODAY, holiday)).toBe(8);
    expect(bestStreak([...done, "2026-12-17"], null, TODAY, holiday)).toBe(8);
  });

  it("is still broken by a missed day next to the time off", () => {
    const missed = done.filter((d) => d !== "2026-12-21");
    expect(habitStreak(missed, null, TODAY, holiday)).toBe(1);
    expect(bestStreak(missed, null, TODAY, holiday)).toBe(5);
  });

  it("holds while the time off is still going on", () => {
    expect(habitStreak(dates(10, 14), null, TODAY, [off("2026-12-15", "2026-12-30")])).toBe(5);
    expect(habitStreak([], null, TODAY, holiday)).toBe(0);
  });
});

describe("time off and a weekly streak", () => {
  // Two a week, met in the weeks of 30 November and 14 December.
  const done = ["2026-12-01", "2026-12-02", "2026-12-15", "2026-12-16"];

  it("a week with a day off in it cannot break the run, nor add to it unless it was met", () => {
    expect(habitStreak(done, 2, TODAY)).toBe(1);
    expect(habitStreak(done, 2, TODAY, [off("2026-12-09")])).toBe(2);
    expect(bestStreak(done, 2, TODAY, [off("2026-12-09")])).toBe(2);
    expect(habitStreak([...done, "2026-12-07", "2026-12-08"], 2, TODAY, [off("2026-12-09")])).toBe(3);
  });

  // The row said "2 of 2 this week", and the week was then left out of the streak.
  it("a week that met the target its days off left it counts", () => {
    const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-21", "2026-12-22"];
    const rest = [off("2026-12-23", "2026-12-27")];
    expect(habitStreak(days, 3, TODAY, rest)).toBe(2);
    expect(bestStreak(days, 3, TODAY, rest)).toBe(2);
    expect(habitStreak(days.slice(0, 4), 3, TODAY, rest)).toBe(1);
  });
});

describe("time off and the week", () => {
  it("counts only the days off with nothing logged", () => {
    expect(emptyDaysOff([off("2026-12-20", "2026-12-22")], "2026-12-21", "2026-12-27", new Set(["2026-12-22"]))).toBe(1);
    expect(emptyDaysOff([], "2026-12-21", "2026-12-27", new Set())).toBe(0);
  });

  it("takes a day off out of the sessions planned, unless it was trained on", () => {
    // DEFAULT_SPLIT rests on Thursday and Sunday.
    const all = [true, true, true, false, true, true, false];
    expect(plannedDays(DEFAULT_SPLIT, TODAY, [], new Set())).toEqual(all);
    expect(plannedDays(DEFAULT_SPLIT, TODAY, [off("2026-12-24", "2026-12-26")], new Set())).toEqual([true, true, true, false, false, false, false]);
    expect(plannedDays(DEFAULT_SPLIT, TODAY, [off("2026-12-24", "2026-12-26")], new Set(["2026-12-25"]))).toEqual([true, true, true, false, true, false, false]);
  });
});

describe("time off and the averages", () => {
  const session = (date: string) => ({ id: date, date, day_name: "Pull" });

  it("leaves days off out of History's sessions a week", () => {
    // 6 sessions over the 84 days, or over the 42 not off.
    const sessions = ["2026-12-01", "2026-12-03", "2026-12-05", "2026-12-08", "2026-12-10", "2026-12-12"].map(session);
    expect(trainingGrid(sessions, TODAY).perWeek).toBe(0.5);
    expect(trainingGrid(sessions, TODAY, [off("2026-10-05", "2026-11-15")]).perWeek).toBe(1);
    expect(trainingGrid([], TODAY, [off("2026-09-01", "2026-12-31")]).perWeek).toBe(0);
  });

  const inputs: ReviewInputs = {
    sessions: [{ date: "2026-12-14", day_name: "Push" }], sets: [], food: [], weights: [], timeOff: [],
    habits: [
      { id: "read", name: "Read", emoji: null, per_week: null, created: "2026-08-01" },
      { id: "run", name: "Run", emoji: null, per_week: 3, created: "2026-08-01" },
    ],
    habitDays: [{ habit_id: "read", date: "2026-12-14" }, { habit_id: "read", date: "2026-12-17" }],
  };

  it("asks less of a week with days off in it", () => {
    const r = weeklyReview({ ...inputs, timeOff: [off("2026-12-16", "2026-12-20")] }, "2026-12-14", DEFAULT_SPLIT, []);
    expect(r.trainingTarget).toBe(2);
    // Read was done on one of the five days off, so that one still counts.
    expect(r.habits.map((h) => [h.id, h.done, h.target])).toEqual([["read", 2, 3], ["run", 0, 2]]);
  });

  it("calls nothing missed in a week wholly off", () => {
    const r = weeklyReview({ ...inputs, sessions: [], timeOff: [off("2026-12-14", "2026-12-20")] }, "2026-12-14", DEFAULT_SPLIT, []);
    expect(r.trainingTarget).toBe(0);
    expect(r.habits.map((h) => [h.id, h.done, h.target])).toEqual([["read", 2, 2]]);
  });
});
