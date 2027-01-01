import { describe, expect, it } from "vitest";
import { amountOf } from "../src/features/nutrition/DiaryList";

describe("amountOf", () => {
  // The space doesn't break, so a unit is never left alone on the next line.
  it.each([
    [0.25, "serving", "0.25 servings"],
    [1.25, "serving", "1.25 servings"],
    [1.5, "serving", "1.5 servings"],
    [1, "serving", "1 serving"],
    [2, "serving", "2 servings"],
    [0.333, "serving", "0.33 servings"],
    [12.25, "g", "12.25 g"],
    [100, "g", "100 g"],
  ] as const)("shows %s %s as logged", (quantity, unit, text) => {
    expect(amountOf({ quantity, unit })).toBe(text.replace(" ", "\u00a0"));
  });
});
