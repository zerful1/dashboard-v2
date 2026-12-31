import { describe, it, expect } from "vitest";
import type { Goal, NutritionTarget, SplitConfig, TimeOff } from "@dashboard/shared";
import { goalsText, habitsText, splitText, targetText, timeOffText } from "../src/features/settings/shortcutText";

const split = (week: SplitConfig["week"]): SplitConfig => ({ days: [{ day_type: 1, label: "Push" }], week });
const goal = (over: Partial<Goal>): Goal => ({
  id: "g", user_id: "u", kind: "weight", exercise_name: null, target_kg: 78, start_kg: 80, created_at: "", ...over,
});

describe("splitText", () => {
  it("counts the training days and names the rest days", () => {
    expect(splitText(split([1, 2, "rest", 3, 4, 5, "rest"]))).toBe("5 days, rest Wed and Sun");
    expect(splitText(split([1, 2, 3, 4, 5, 6, "rest"]))).toBe("6 days, rest Sun");
    expect(splitText(split([1, "rest", 2, "rest", 3, "rest", 4]))).toBe("4 days, rest Tue, Thu and Sat");
  });
  it("says only the count with no rest day", () => {
    expect(splitText(split([1, 2, 3, 4, 5, 6, 7]))).toBe("7 days");
  });
});

describe("targetText", () => {
  it("gives calories and protein", () => {
    expect(targetText({ calories: 2402, protein_g: 180 } as NutritionTarget)).toBe("2,402\u00a0kcal, 180\u00a0g\u00a0protein");
  });
  it("says Not set without one", () => {
    expect(targetText(null)).toBe("Not set");
  });
});

describe("goalsText", () => {
  it("gives the weight goal and counts the lifts", () => {
    expect(goalsText([goal({}), goal({ id: "l", kind: "lift", exercise_name: "Squat", target_kg: 140 })])).toBe("78 kg, 1 lift");
    expect(goalsText([goal({ kind: "lift", exercise_name: "A" }), goal({ id: "b", kind: "lift", exercise_name: "B" })])).toBe("2 lifts");
  });
  it("says Not set without any", () => {
    expect(goalsText([])).toBe("Not set");
  });
});

describe("timeOffText", () => {
  const off = (start_date: string, end_date: string): TimeOff => ({ id: start_date, user_id: "u", start_date, end_date, reason: null, created_at: "" });
  it("gives the days off now, then the next ones", () => {
    const all = [off("2026-08-08", "2026-08-16"), off("2026-12-28", "2027-01-03"), off("2026-10-10", "2026-10-10")];
    expect(timeOffText(all, "2026-08-16")).toBe("8–16 Aug");
    expect(timeOffText(all, "2026-08-17")).toBe("10 Oct");
    expect(timeOffText(all, "2026-10-11")).toBe("28 Dec – 3 Jan 2027");
  });
  it("says None booked once the last has passed", () => {
    expect(timeOffText([off("2026-08-08", "2026-08-16")], "2026-08-17")).toBe("None booked");
    expect(timeOffText([], "2026-08-17")).toBe("None booked");
  });
});

describe("habitsText", () => {
  it("counts them", () => {
    expect(habitsText(0)).toBe("No habits");
    expect(habitsText(1)).toBe("1 habit");
    expect(habitsText(2)).toBe("2 habits");
  });
});
