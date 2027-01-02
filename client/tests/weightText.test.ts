import { describe, it, expect } from "vitest";
import { shiftISO, type TrendFit } from "@dashboard/shared";
import { goalLine, latestText, rateLine } from "../src/features/weight/weightText";

const TODAY = "2026-10-14"; // a Wednesday
const fit = (ratePerWeek: number, current = 82): TrendFit => ({ status: "fit", ratePerWeek, current, onLine: current, slope: ratePerWeek / 7 });
const goal = (target_kg: number, start_kg: number | null = 84) => ({ id: "g", kind: "weight" as const, target_kg, start_kg });

describe("rateLine", () => {
  it("words a falling rate, green toward a lower goal", () => {
    expect(rateLine(fit(-0.4), goal(78))).toEqual({ kind: "rate", arrow: "▼", text: "−0.4 kg a week", tone: "good" });
  });
  // +0.1 kg a week, with 0.9 kg to go, stood beside a date 24 weeks away.
  it("gives a slow rate its second decimal", () => {
    expect(rateLine(fit(0.059), goal(84))).toMatchObject({ text: "+0.06 kg a week" });
    expect(rateLine(fit(-0.2), goal(78))).toMatchObject({ text: "−0.2 kg a week" });
  });
  it("leaves a rate away from the goal neutral, never amber or red", () => {
    expect(rateLine(fit(0.4), goal(78))).toMatchObject({ arrow: "▲", text: "+0.4 kg a week", tone: "neutral" });
  });
  // Past a reached goal, carrying on is not progress, matching "reached" (weightGoalReached).
  it("goes neutral once the goal is reached", () => {
    expect(rateLine(fit(-0.5, 77.9), goal(78))).toMatchObject({ kind: "rate", tone: "neutral" });
    expect(rateLine(fit(-0.5, 78.1), goal(78))).toMatchObject({ tone: "good" });
  });
  it("is neutral without a goal", () => {
    expect(rateLine(fit(-0.4), null)).toMatchObject({ tone: "neutral" });
  });
  it("calls under 0.05 kg a week flat, the projection's own threshold", () => {
    expect(rateLine(fit(-0.04), goal(78))).toEqual({ kind: "flat" });
    expect(rateLine(fit(-0.05), goal(78))).toMatchObject({ kind: "rate" });
  });
  it("says how many weigh-ins a rate still needs", () => {
    expect(rateLine({ status: "not-enough-data", have: 9, need: 14 }, goal(78))).toEqual({ kind: "none", have: 9, need: 14 });
  });
});

describe("a week without a weigh-in", () => {
  it("gives no rate, and only the goal's target", () => {
    expect(rateLine({ status: "stale" }, goal(78))).toEqual({ kind: "stale" });
    const old = daily(28, 80, -0.7).map((p) => ({ ...p, date: shiftISO(p.date, -10) }));
    expect(goalLine(goal(79.2), old, TODAY)).toEqual({ target: "Goal 79.2 kg", status: null });
  });
});

describe("latestText", () => {
  it("says today, yesterday, or the date", () => {
    expect(latestText(81.8, TODAY, TODAY)).toBe("81.8 kg today");
    expect(latestText(81.8, shiftISO(TODAY, -1), TODAY)).toBe("81.8 kg yesterday");
    expect(latestText(81.8, "2026-10-03", TODAY)).toBe("81.8 kg on 3 Oct");
    expect(latestText(80, "2025-12-30", TODAY)).toBe("80.0 kg on 30 Dec 2025");
  });
});

/** n daily weigh-ins ending today, on an exact line at `perWeek` that ends at `endKg`. */
const daily = (n: number, endKg: number, perWeek: number) =>
  Array.from({ length: n }, (_, i) => ({ date: shiftISO(TODAY, -(n - 1 - i)), kg: endKg - (perWeek * (n - 1 - i)) / 7 }));
describe("goalLine", () => {
  it("names the Monday the trend reaches the goal", () => {
    // From 80 at -0.5 kg a week, 79 is 14 days away: Wed 28 Oct, whose Monday is 26 Oct.
    expect(goalLine(goal(79), daily(14, 80, -0.5), TODAY)).toEqual({ target: "Goal 79 kg", status: "around 26 Oct" });
  });
  it("says reached, moving away, no date, and over a year", () => {
    expect(goalLine(goal(81), daily(14, 80, -0.5), TODAY)).toEqual({ target: "Goal 81 kg", status: "reached" });
    expect(goalLine(goal(78), daily(14, 80, 0.5), TODAY)).toEqual({ target: "Goal 78 kg", status: "moving away" });
    expect(goalLine(goal(78), daily(14, 80, -0.01), TODAY)).toEqual({ target: "Goal 78 kg", status: "no date at this rate" });
    expect(goalLine(goal(70), daily(14, 80, -0.1), TODAY)).toEqual({ target: "Goal 70 kg", status: "over a year away" });
  });
  it("names only the target while there is too little to project from", () => {
    expect(goalLine(goal(78), daily(5, 80, -0.5), TODAY)).toEqual({ target: "Goal 78 kg", status: null });
  });
});
