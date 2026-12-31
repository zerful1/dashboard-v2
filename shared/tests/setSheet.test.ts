import { describe, it, expect } from "vitest";
import { carriesOn, lastTimeRows, sheetDefaults, type WorkoutSet } from "../src";

const s = (n: number, weight = 80, reps = 8, over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `s${n}-${weight}`,
  user_id: "u1",
  session_id: "x",
  exercise_name: "Row",
  set_number: n,
  weight_kg: weight,
  reps,
  reps_left: null,
  reps_right: null,
  is_bodyweight: false,
  ...over,
});

describe("lastTimeRows", () => {
  it("lines today up against last time by set number, and puts the rest below", () => {
    const r = lastTimeRows([s(1, 82.5, 8), s(2, 82.5, 7)], [s(1), s(2), s(3, 80, 7), s(4, 80, 6)]);
    expect(r.next).toBe(3);
    expect(r.rows.map((row) => [row.n, row.last?.reps, row.today?.weight_kg])).toEqual([
      [1, 8, 82.5],
      [2, 8, 82.5],
      [3, 7, undefined],
      [4, 6, undefined],
    ]);
    expect(r.nextLast?.reps).toBe(7);
  });

  it("puts a set logged again back into the place of the one deleted", () => {
    const r = lastTimeRows([s(1), s(3)], [s(1), s(2, 80, 9), s(3)]);
    expect(r.next).toBe(2);
    expect(r.nextLast?.reps).toBe(9);
    expect(r.rows.map((row) => [row.n, row.today?.set_number ?? null, row.last?.set_number ?? null])).toEqual([
      [1, 1, 1],
      [2, null, 2],
      [3, 3, 3],
    ]);
  });

  it("carries on past the highest once every place below it is taken", () => {
    expect(lastTimeRows([s(3), s(1), s(2)], []).next).toBe(4);
  });

  it("starts at set 1, with the rest of last time after it", () => {
    const r = lastTimeRows([], [s(1), s(2)]);
    expect(r.next).toBe(1);
    expect(r.nextLast?.set_number).toBe(1);
    expect(r.rows.map((x) => x.n)).toEqual([1, 2]);
  });

  it("works with no last time at all", () => {
    const r = lastTimeRows([s(1)], []);
    expect(r.rows).toEqual([{ n: 1, last: null, today: s(1) }, { n: 2, last: null, today: null }]);
    expect(r).toMatchObject({ next: 2, nextLast: null });
  });
});

describe("sheetDefaults", () => {
  it("starts from the previous set weight today, with last time reps as the hint", () => {
    const d = sheetDefaults([s(1, 82.5, 8), s(2, 85, 6)], [s(1), s(2), s(3, 80, 7)], 3);
    expect(d).toMatchObject({ weight: "85", weightHint: "80", repsHint: "7", bodyweight: false });
  });

  // 60, 80, 100: after the 60, opening the lift again offered 60 kg with the 8 reps of the 80.
  it("goes on up as last time did, while today repeats it", () => {
    const last = [s(1, 60, 10), s(2, 80, 8), s(3, 100, 5)];
    expect(sheetDefaults([s(1, 60, 9)], last, 2)).toMatchObject({ weight: "80", repsHint: "8" });
    expect(sheetDefaults([s(1, 60), s(2, 80)], last, 3)).toMatchObject({ weight: "100", repsHint: "5" });
    // One weight changed, and today goes its own way.
    expect(sheetDefaults([s(1, 60), s(2, 82.5)], last, 3).weight).toBe("82.5");
    // Past last time's end there is nothing to go on to.
    expect(sheetDefaults([s(1, 60), s(2, 80), s(3, 100)], last, 4).weight).toBe("100");
  });

  it("takes the weight of the set before it, not of a later one", () => {
    expect(sheetDefaults([s(1, 82.5), s(3, 90)], [], 2).weight).toBe("82.5");
    // Nothing comes before set 1.
    expect(sheetDefaults([s(2, 85), s(3, 90)], [], 1).weight).toBe("90");
  });

  it("before the first set, leaves the weight empty and hints last time set 1", () => {
    expect(sheetDefaults([], [s(1, 80, 8), s(2, 77.5, 6)], 1)).toMatchObject({ weight: "", weightHint: "80", repsHint: "8" });
  });

  it("falls back to the final set when last time had fewer", () => {
    expect(sheetDefaults([s(1), s(2), s(3)], [s(1, 80, 8), s(2, 80, 6)], 4)).toMatchObject({ weightHint: "80", repsHint: "6" });
  });

  it("hints nothing with no last time", () => {
    expect(sheetDefaults([], [], 1)).toEqual({
      weight: "",
      added: "",
      weightHint: null,
      repsHint: null,
      leftHint: null,
      rightHint: null,
      bodyweight: false,
    });
  });

  it("hints each side of a single-sided set", () => {
    const sided = s(2, 30, 8, { reps_left: 8, reps_right: 10 });
    expect(sheetDefaults([], [s(1), sided], 2)).toMatchObject({ repsHint: "8", leftHint: "8", rightHint: "10" });
  });

  it("turns bodyweight on after a bodyweight set, and leaves the weight empty", () => {
    expect(sheetDefaults([s(1, 0, 10, { is_bodyweight: true })], [], 2)).toMatchObject({ bodyweight: true, weight: "" });
  });

  it("before any set, follows the matching set of last time for bodyweight", () => {
    const bw = s(1, 0, 10, { is_bodyweight: true });
    expect(sheetDefaults([], [bw], 1)).toMatchObject({ bodyweight: true, weightHint: null, repsHint: "10" });
    // The previous set today outranks last time.
    expect(sheetDefaults([s(1, 20, 10)], [bw, { ...bw, set_number: 2 }], 2).bodyweight).toBe(false);
  });
});

describe("sheetDefaults, added weight", () => {
  const bw = (n: number, added: number) => s(n, added, 8, { is_bodyweight: true });

  it("starts from today's previous bodyweight set, else last time's matching one", () => {
    expect(sheetDefaults([], [bw(1, 10), bw(2, 5)], 2).added).toBe("5");
    expect(sheetDefaults([bw(1, 12.5)], [bw(1, 10), bw(2, 5)], 2).added).toBe("12.5");
    // Plain today outranks added last time.
    expect(sheetDefaults([bw(1, 0)], [bw(1, 10), bw(2, 5)], 2).added).toBe("");
  });

  it("keeps added and ordinary weight apart", () => {
    expect(sheetDefaults([s(1, 80)], [s(1, 80)], 2)).toMatchObject({ weight: "80", added: "" });
    expect(sheetDefaults([bw(1, 10)], [bw(1, 10)], 2)).toMatchObject({ weight: "", weightHint: null, added: "10" });
  });
});

describe("carriesOn", () => {
  const bw = (n: number, added: number) => s(n, added, 8, { is_bodyweight: true });

  it("is last time's set only after the same sets, kind for kind", () => {
    expect(carriesOn([bw(1, 0)], [bw(1, 0), bw(2, 10)], 2)?.weight_kg).toBe(10);
    expect(carriesOn([s(1, 10)], [bw(1, 10), bw(2, 20)], 2)).toBeNull();
    // A bodyweight set after an ordinary one would flip the switch by itself.
    expect(carriesOn([s(1, 60)], [s(1, 60), bw(2, 0)], 2)).toBeNull();
    expect(carriesOn([], [s(1, 60)], 1)).toBeNull();
  });
});
