import { describe, it, expect } from "vitest";
import { evaluateRename } from "../src/domain/exerciseName";

const rows = [
  { exercise_name: "Bench Press", day_type: 3 },
  { exercise_name: "Lateral Raise", day_type: 3 },
  { exercise_name: "Incline DB Press", day_type: 5 },
  { exercise_name: "Lateral Raise", day_type: 5 },
];

describe("evaluateRename", () => {
  it("reports no collision and no merge for an unused name", () => {
    expect(evaluateRename(rows, "Bench Press", 3, "Paused Bench Press")).toEqual({
      sameDayCollision: false,
      collisionDay: null,
      mergeWith: null,
    });
  });

  it("blocks a name already used on the same day", () => {
    expect(evaluateRename(rows, "Bench Press", 3, "Lateral Raise")).toEqual({
      sameDayCollision: true,
      collisionDay: 3,
      mergeWith: null,
    });
  });

  it("matches same-day collisions case-insensitively", () => {
    expect(evaluateRename(rows, "Bench Press", 3, "lateral raise")).toEqual({
      sameDayCollision: true,
      collisionDay: 3,
      mergeWith: null,
    });
  });

  it("allows a name used only on another day and reports the merge target", () => {
    expect(evaluateRename(rows, "Bench Press", 3, "Incline DB Press")).toEqual({
      sameDayCollision: false,
      collisionDay: null,
      mergeWith: "Incline DB Press",
    });
  });

  it("returns the existing exact casing as the merge target", () => {
    expect(evaluateRename(rows, "Bench Press", 3, "incline db press")).toEqual({
      sameDayCollision: false,
      collisionDay: null,
      mergeWith: "Incline DB Press",
    });
  });

  it("does not treat the renamed exercise itself as a collision or merge", () => {
    // Re-casing in place: 'Bench Press' → 'bench press' on the same day.
    expect(evaluateRename(rows, "Bench Press", 3, "bench press")).toEqual({
      sameDayCollision: false,
      collisionDay: null,
      mergeWith: null,
    });
  });

  it("blocks when another day of the old name already has the new one", () => {
    // 'Lateral Raise' is on days 3 and 5, and day 5 already has the press: it would be listed twice.
    expect(evaluateRename(rows, "Lateral Raise", 3, "Incline DB Press")).toEqual({
      sameDayCollision: true,
      collisionDay: 5,
      mergeWith: null,
    });
  });

  it("trims the new name before comparing", () => {
    expect(evaluateRename(rows, "Bench Press", 3, "  Lateral Raise  ")).toEqual({
      sameDayCollision: true,
      collisionDay: 3,
      mergeWith: null,
    });
  });
});

describe("evaluateRename across days", () => {
  const two = [
    { exercise_name: "Curl", day_type: 1 },
    { exercise_name: "Curl", day_type: 2 },
    { exercise_name: "Hammer", day_type: 2 },
  ];

  it("blocks when another day holding the old name already has the new one, and says which", () => {
    expect(evaluateRename(two, "Curl", 1, "hammer")).toEqual({
      sameDayCollision: true,
      collisionDay: 2,
      mergeWith: null,
    });
  });

  it("does not block on a day taken out of the split, which the user could not fix", () => {
    expect(evaluateRename(two, "Curl", 1, "Hammer", [1])).toEqual({
      sameDayCollision: false,
      collisionDay: null,
      mergeWith: "Hammer",
    });
  });

  it("prefers the exact spelling when two differ only by capitals", () => {
    const history = [
      { exercise_name: "ROW", day_type: 0 },
      { exercise_name: "Row", day_type: 0 },
    ];
    expect(evaluateRename(history, "Pull", 1, "Row").mergeWith).toBe("Row");
  });
});
