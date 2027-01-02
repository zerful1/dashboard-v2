import { describe, it, expect } from "vitest";
import { reviewDays, reviewHabits, weekNumbers, weeklyReview, type ReviewInputs } from "../src/domain/insights/review";
import { DEFAULT_SPLIT } from "../src/domain/splitRotation";
import type { NutritionTarget } from "../src/types";
import { periodRows } from "../src/domain/weight";

// 2026-09-21 is a Monday; its week runs to Sunday 2026-09-27.
const empty: ReviewInputs = { sessions: [], sets: [], food: [], weights: [], habits: [], habitDays: [], timeOff: [] };
const on = (...dates: string[]) => dates.map((date) => ({ date, day_name: "Push" }));
const set = (date: string, weight_kg: number, reps: number, is_bodyweight = false) =>
  ({ date, weight_kg, reps, is_bodyweight });
const target = (effective_from: string, calories: number, protein_g: number): NutritionTarget => ({
  id: effective_from, user_id: "u", effective_from, goal_mode: "cut", calories, protein_g, fat_g: 70, carbs_g: 200,
  created_at: `${effective_from}T00:00:00Z`,
});

describe("weekNumbers", () => {
  it("gives the Weight page's week average, so the two screens agree", () => {
    // Mean 79.85: its float shows 79.8 at toFixed(1), where the Weight page rounds to 79.9.
    const kgs = [80.5, 79.2, 79.9, 79.8];
    const weights = kgs.map((weight_kg, i) => ({ date: `2026-09-2${4 - i}`, weight_kg }));
    const points = weights.map((w) => ({ date: w.date, kg: w.weight_kg }));
    const week = periodRows(points, "week", "2026-09-21", "2026-09-30").find((r) => r.start === "2026-09-21");
    expect(week?.kind === "period" && week.average).toBe(79.9);
    expect(weekNumbers({ ...empty, weights }, "2026-09-21").weight.average).toBe(79.9);
  });

  it("counts training days, sets and volume, leaving bodyweight sets out of volume", () => {
    const n = weekNumbers({
      ...empty,
      sessions: on("2026-09-22", "2026-09-24", "2026-09-24", "2026-09-28"),
      sets: [set("2026-09-22", 60, 5), set("2026-09-24", 62.5, 4), set("2026-09-24", 0, 10, true), set("2026-09-24", 10, 6, true), set("2026-09-28", 70, 5)],
    }, "2026-09-21");
    expect(n.training).toEqual({ days: 2, sets: 4, volume: 550 });
  });

  it("reads a week with no food as not logged, never as zero", () => {
    expect(weekNumbers(empty, "2026-09-21").food).toEqual({ daysLogged: 0, avgKcal: null, avgProteinG: null });
  });

  it("averages food over the days logged, not over seven", () => {
    const n = weekNumbers({
      ...empty,
      food: [
        { date: "2026-09-22", calories: 1000, protein_g: 80 },
        { date: "2026-09-22", calories: 1400, protein_g: 100 },
        { date: "2026-09-25", calories: 2000, protein_g: 160 },
      ],
    }, "2026-09-21");
    expect(n.food).toEqual({ daysLogged: 2, avgKcal: 2200, avgProteinG: 170 });
  });

  it("averages the weigh-ins inside the week only", () => {
    const n = weekNumbers({
      ...empty,
      weights: [{ date: "2026-09-20", weight_kg: 90 }, { date: "2026-09-22", weight_kg: 78 }, { date: "2026-09-27", weight_kg: 77 }],
    }, "2026-09-21");
    expect(n.weight).toEqual({ average: 77.5, weighIns: 2 });
    expect(weekNumbers(empty, "2026-09-21").weight).toEqual({ average: null, weighIns: 0 });
  });
});

describe("the figures other screens show too", () => {
  it("adds food up from the figures Food's rows show", () => {
    const food = Array.from({ length: 3 }, () => ({ date: "2026-09-22", calories: 100.4, protein_g: 7.4 }));
    expect(weekNumbers({ ...empty, food }, "2026-09-21").food).toEqual({ daysLogged: 1, avgKcal: 300, avgProteinG: 21 });
    expect(weeklyReview({ ...empty, food }, "2026-09-21", DEFAULT_SPLIT, []).days[1]!.kcal).toBe(300);
  });
});

describe("weeklyReview", () => {
  it("pairs the week with the one before it, across a month end", () => {
    const r = weeklyReview({ ...empty, sessions: on("2026-09-23", "2026-09-30", "2026-10-02") }, "2026-09-28", DEFAULT_SPLIT, []);
    expect(r.week).toBe("2026-09-28");
    expect(r.current.training.days).toBe(2);
    expect(r.previous.training.days).toBe(1);
  });

  it("takes the training target from the split and the food target from the week", () => {
    const r = weeklyReview(empty, "2026-09-21", DEFAULT_SPLIT, [target("2026-06-09", 2402, 180)]);
    expect(r.trainingTarget).toBe(5);
    expect(r.foodTarget).toEqual({ calories: 2402, proteinG: 180 });
    expect(weeklyReview(empty, "2026-09-21", DEFAULT_SPLIT, []).foodTarget).toBeNull();
  });

  // Four sessions of a four-day split read "4 of 5 days" once the split had five.
  it("holds a week trained on another split against no target", () => {
    const sessions = [...on("2026-09-21"), { date: "2026-09-22", day_name: "Lower B" }, { date: "2026-09-14", day_name: "Upper A" }];
    expect(weeklyReview({ ...empty, sessions }, "2026-09-21", DEFAULT_SPLIT, []).trainingTarget).toBe(0);
    // The week before it was another's, which says nothing of this one.
    expect(weeklyReview({ ...empty, sessions: [sessions[0]!, sessions[2]!] }, "2026-09-21", DEFAULT_SPLIT, []).trainingTarget).toBe(5);
  });

  // Food judges each day by the target it had, so a week judged by Sunday's named other days as over.
  it("judges each day by its own target when it changed, and the average by theirs", () => {
    const targets = [target("2026-06-09", 2200, 180), target("2026-09-24", 2550, 170)];
    const food = (date: string, calories: number) => ({ date, calories, protein_g: 150 });
    const r = weeklyReview({ ...empty, food: [food("2026-09-21", 2395), food("2026-09-25", 2500)] }, "2026-09-21", DEFAULT_SPLIT, targets);
    expect(r.days.map((d) => d.target)).toEqual([2200, 2200, 2200, 2550, 2550, 2550, 2550]);
    // One logged day under each.
    expect(r.foodTarget).toEqual({ calories: 2375, proteinG: 175 });
  });

  it("leaves the days before the first target without one", () => {
    const r = weeklyReview(empty, "2026-09-21", DEFAULT_SPLIT, [target("2026-09-26", 2550, 170)]);
    expect(r.days.map((d) => d.target)).toEqual([null, null, null, null, null, 2550, 2550]);
    expect(r.foodTarget).toEqual({ calories: 2550, proteinG: 170 });
  });
});

describe("reviewDays", () => {
  const inputs: ReviewInputs = {
    ...empty,
    sessions: on("2026-09-21", "2026-09-23", "2026-09-28"),
    food: [
      { date: "2026-09-22", calories: 1000, protein_g: 80 },
      { date: "2026-09-22", calories: 1400, protein_g: 100 },
      { date: "2026-09-20", calories: 9999, protein_g: 1 },
    ],
    weights: [
      { date: "2026-09-21", weight_kg: 80.4 },
      { date: "2026-09-27", weight_kg: 79.9 },
      { date: "2026-09-28", weight_kg: 70 },
    ],
  };

  it("gives the seven days from the Monday, each with its training, calories and weigh-in", () => {
    expect(reviewDays(inputs, "2026-09-21", [target("2026-09-22", 2402, 180)])).toEqual([
      { date: "2026-09-21", trained: true, kcal: null, target: null, weightKg: 80.4 },
      { date: "2026-09-22", trained: false, kcal: 2400, target: 2402, weightKg: null },
      { date: "2026-09-23", trained: true, kcal: null, target: 2402, weightKg: null },
      { date: "2026-09-24", trained: false, kcal: null, target: 2402, weightKg: null },
      { date: "2026-09-25", trained: false, kcal: null, target: 2402, weightKg: null },
      { date: "2026-09-26", trained: false, kcal: null, target: 2402, weightKg: null },
      { date: "2026-09-27", trained: false, kcal: null, target: 2402, weightKg: 79.9 },
    ]);
  });

  it("is what the weekly review returns as its days", () => {
    expect(weeklyReview(inputs, "2026-09-21", DEFAULT_SPLIT, []).days).toEqual(reviewDays(inputs, "2026-09-21", []));
  });
});

describe("reviewHabits", () => {
  const habit = (id: string, over: Partial<ReviewInputs["habits"][number]> = {}) =>
    ({ id, name: id, emoji: null, per_week: null, created: "2026-08-01", ...over });
  const on = (habit_id: string, ...dates: string[]) => dates.map((date) => ({ habit_id, date }));

  it("counts each habit's days in the week, of 7 or of its own target", () => {
    const inputs = {
      ...empty,
      habits: [habit("Stretch"), habit("Run", { per_week: 3 })],
      habitDays: [...on("Stretch", "2026-09-20", "2026-09-21", "2026-09-27", "2026-09-28"), ...on("Run", "2026-09-22", "2026-09-24")],
    };
    expect(reviewHabits(inputs, "2026-09-21")).toEqual([
      { id: "Stretch", name: "Stretch", emoji: null, done: 2, target: 7 },
      { id: "Run", name: "Run", emoji: null, done: 2, target: 3 },
    ]);
    expect(weeklyReview(inputs, "2026-09-21", DEFAULT_SPLIT, []).habits).toHaveLength(2);
  });

  it("shows a missed week as 0, but not one from before the habit was added", () => {
    const inputs = { ...empty, habits: [habit("Stretch", { created: "2026-09-27" })] };
    expect(reviewHabits(inputs, "2026-09-21").map((h) => h.done)).toEqual([0]);
    expect(reviewHabits(inputs, "2026-09-14")).toEqual([]);
  });

  it("asks nothing of the days before it was added, in the week it was", () => {
    const inputs = {
      ...empty,
      habits: [habit("Floss", { created: "2026-09-24" }), habit("Run", { per_week: 5, created: "2026-09-24" })],
      habitDays: [...on("Floss", "2026-09-24", "2026-09-25", "2026-09-26", "2026-09-27"), ...on("Run", "2026-09-26")],
    };
    expect(reviewHabits(inputs, "2026-09-21").map((h) => [h.id, h.done, h.target])).toEqual([["Floss", 4, 4], ["Run", 1, 4]]);
  });

  it("keeps an earlier week the habit was ticked in", () => {
    const inputs = { ...empty, habits: [habit("Stretch", { created: "2026-10-05" })], habitDays: on("Stretch", "2026-09-22") };
    expect(reviewHabits(inputs, "2026-09-21").map((h) => h.done)).toEqual([1]);
  });
});
