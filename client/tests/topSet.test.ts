import { describe, it, expect } from "vitest";
import type { WorkoutSet } from "@dashboard/shared";
import { topSet } from "../src/features/gym/topSet";

const set = (set_number: number, weight_kg: number, reps: number, is_bodyweight = false): WorkoutSet => ({
  id: `s${set_number}`, user_id: "u1", session_id: "a", exercise_name: "Row", set_number,
  weight_kg, reps, reps_left: null, reps_right: null, is_bodyweight,
});

describe("topSet", () => {
  // The list said 60 × 8 where Stats and Insights had 60 × 10.
  it("is the heaviest, and of two as heavy the one with more reps", () => {
    expect(topSet([set(1, 60, 8), set(2, 60, 10), set(3, 50, 15)])!.set_number).toBe(2);
    expect(topSet([set(1, 60, 10), set(2, 60, 8)])!.set_number).toBe(1);
  });

  it("puts added weight before a weighted set only when there is no weighted one", () => {
    expect(topSet([set(1, 40, 8, true), set(2, 20, 5)])!.set_number).toBe(2);
    expect(topSet([set(1, 0, 12, true), set(2, 5, 6, true)])!.set_number).toBe(2);
    expect(topSet([])).toBeNull();
  });
});
