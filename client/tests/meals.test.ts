import { describe, it, expect } from "vitest";
import type { FoodLogEntry } from "@dashboard/shared";
import { clockOf, groupByMeal, instantOn, mealAt, timeLabel } from "../src/features/nutrition/meals";
import { brandLabel } from "../src/features/nutrition/brandLabel";

/** Built from local parts, so these hold in any timezone. */
const at = (h: number, m = 0, s = 0, day = 23) => new Date(2026, 8, day, h, m, s).toISOString();
const entry = (over: Partial<FoodLogEntry>): FoodLogEntry => ({
  id: "e1", user_id: "u", date: "2026-09-23", logged_at: at(8), food_item_id: null,
  name: "Oats", quantity: 60, unit: "g", calories: 225, protein_g: 7, fat_g: 4, carbs_g: 36,
  fibre_g: null, sugar_g: null, sat_fat_g: null, salt_g: null, ...over,
});

describe("mealAt", () => {
  it.each([
    [0, 0, 0, "Breakfast"],
    [10, 59, 59, "Breakfast"],
    [11, 0, 0, "Lunch"],
    [14, 59, 59, "Lunch"],
    [15, 0, 0, "Snacks"],
    [16, 59, 59, "Snacks"],
    [17, 0, 0, "Dinner"],
    [23, 59, 59, "Dinner"],
  ])("puts %i:%i:%i in the right meal", (h, m, s, meal) => {
    expect(mealAt(at(h, m, s))).toBe(meal);
  });
});

describe("timeLabel", () => {
  it("names the meal a time puts the food in, and none for an empty box", () => {
    expect(["09:12", "11:00", "16:59", "19:30", ""].map(timeLabel)).toEqual(["Time, breakfast", "Time, lunch", "Time, snacks", "Time, dinner", "Time"]);
  });
});

describe("groupByMeal", () => {
  it("leaves out meals with nothing in them, and keeps the day's order", () => {
    const groups = groupByMeal([entry({ id: "d", logged_at: at(19) }), entry({ id: "b", logged_at: at(8) })]);
    expect(groups.map((g) => g.meal)).toEqual(["Breakfast", "Dinner"]);
    expect(groupByMeal([])).toEqual([]);
  });

  it("adds the calories its rows show", () => {
    const [g] = groupByMeal([entry({ calories: 100.4 }), entry({ id: "e2", calories: 100.4 }), entry({ id: "e3", calories: 100.4 })]);
    expect(g!.kcal).toBe(300);
  });

  // Food added to a past day keeps the instant it was typed in, on a later date.
  it("sorts by the clock, not by the date it was logged on", () => {
    const [g] = groupByMeal([
      entry({ id: "late", name: "Eggs", logged_at: at(9, 30, 0, 23) }),
      entry({ id: "early", name: "Oats", logged_at: at(7, 10, 0, 25) }),
    ]);
    expect(g!.entries.map((e) => e.name)).toEqual(["Oats", "Eggs"]);
  });
});

describe("the time field", () => {
  it("reads and writes the device's own clock, on the entry's date", () => {
    expect(clockOf(at(8, 5))).toBe("08:05");
    expect(clockOf("")).toBe("");
    expect(instantOn("2026-09-23", "12:30")).toBe(at(12, 30));
  });
});

describe("brandLabel", () => {
  it.each([
    ["aldi, ashfield-farm", "Aldi"],
    ["asda", "Asda"],
    ["ashfield-farm", "Ashfield Farm"],
    ["sainsbury-s", "Sainsbury's"],
    ["kellogg-s-special", "Kellogg's Special"],
    ["m-s", "M S"],
    ["bol-foods", "Bol Foods"],
    ["müller", "Müller"],
    ["Ben & Jerry's, unilever", "Ben & Jerry's"],
    ["innocent Drinks", "innocent Drinks"],
    ["Coca-Cola", "Coca-Cola"],
  ])("writes %s as %s", (raw, shown) => {
    expect(brandLabel(raw)).toBe(shown);
  });

  it("has nothing to say without a brand", () => {
    for (const none of [undefined, null, "", " , "]) expect(brandLabel(none)).toBeNull();
  });
});
