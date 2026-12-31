import { describe, it, expect } from "vitest";
import { cardioFacts, setCell } from "../src/domain/format";

const plain = { weight_kg: 36.3, reps: 7, is_bodyweight: false };

describe("set formatting", () => {
  it("reads a set for a table cell, whose column already says kg", () => {
    expect(setCell(plain)).toBe("36.3 × 7");
    // NULL sides from the database are a plain set too.
    expect(setCell({ ...plain, reps_left: null, reps_right: null })).toBe("36.3 × 7");
    expect(setCell({ ...plain, reps_left: 7, reps_right: 8 })).toBe("36.3 × L7\u00a0R8");
    expect(setCell({ ...plain, weight_kg: 0, is_bodyweight: true })).toBe("BW × 7");
  });

  it("shows both sides of a bodyweight single-sided set, equal sides included", () => {
    const s = { weight_kg: 0, reps: 10, is_bodyweight: true, reps_left: 10, reps_right: 10 };
    expect(setCell(s)).toBe("BW × L10\u00a0R10");
  });

  it("shows the weight added to a bodyweight set", () => {
    const s = { weight_kg: 10, reps: 8, is_bodyweight: true };
    expect(setCell(s)).toBe("BW+10 × 8");
    expect(setCell({ ...s, weight_kg: 2.5, reps_left: 8, reps_right: 9 })).toBe("BW+2.5 × L8\u00a0R9");
  });
});

describe("cardio figures", () => {
  const none = { distance_miles: null, duration_minutes: null, speed: null, incline: null, calories_burned: null };
  const entry = { id: "c", user_id: "u", session_id: "s", exercise: "Treadmill", ...none, created_at: "" };

  // A space that doesn't break: a narrow row put "150" at the end of one line and "kcal" on the next.
  it("gives each figure its unit, a space before every one but the incline's", () => {
    const all = { ...entry, distance_miles: 2, duration_minutes: 15, speed: 4, incline: 2.5, calories_burned: 150 };
    expect(cardioFacts(all)).toBe("2\u00a0mi, 15\u00a0min, 4\u00a0mph, 2.5%, 150\u00a0kcal");
  });

  it("leaves out what was not recorded", () => {
    expect(cardioFacts({ ...entry, incline: 0 })).toBe("0%");
    expect(cardioFacts(entry)).toBe("");
  });
});
