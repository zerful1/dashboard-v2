import { describe, it, expect } from "vitest";
import type { LiftChartPoint } from "@dashboard/shared";
import { dayAt, liftReadout, repCountShown } from "../src/features/weight/WeightChart";

const point = (date: string, set: Partial<LiftChartPoint["set"]>, isBest = false): LiftChartPoint => ({
  date,
  value: set.weight_kg ?? 0,
  isBest,
  set: { date, weight_kg: 0, reps: 0, reps_left: null, reps_right: null, is_bodyweight: false, ...set },
});

// A tap picks the day whose column it lands in; the columns share the width equally.
describe("LiftChart's tap target", () => {
  const plot = { x: 32, width: 320 }; // 4 days: columns of 80 px from x = 32

  it("picks the day whose column the tap lands in", () => {
    expect(dayAt(33, plot, 4)).toBe(0);
    expect(dayAt(111, plot, 4)).toBe(0);
    expect(dayAt(112, plot, 4)).toBe(1);
    expect(dayAt(351, plot, 4)).toBe(3);
  });

  it("clamps a tap in the axis gutters to the nearest day", () => {
    expect(dayAt(5, plot, 4)).toBe(0);
    expect(dayAt(360, plot, 4)).toBe(3);
  });
});

// Two digits are nearly 16 px wide: in columns of 17 they read as one long number.
describe("LiftChart's rep counts", () => {
  it("shows every day's count when the columns have room", () => {
    expect(repCountShown(20, 0, 5)).toBe(true);
    expect(repCountShown(40, 3, 5)).toBe(true);
  });

  it("shows only the picked day's count on a crowded chart", () => {
    expect(repCountShown(17, 0, 5)).toBe(false);
    expect(repCountShown(6, 5, 5)).toBe(true);
  });
});

// The tap's answer: the exact set, in a fixed line that never leaves the screen.
describe("LiftChart's readout", () => {
  it("names the day and the exact set", () => {
    expect(liftReadout(point("2026-10-02", { weight_kg: 75, reps: 8 }), "2026-11-07")).toEqual(["75 × 8", "2 Oct"]);
  });

  it("says so on a new high", () => {
    expect(liftReadout(point("2026-10-02", { weight_kg: 75, reps: 8 }, true), "2026-11-07")).toEqual(["75 × 8", "2 Oct, new high"]);
  });

  it("shows both sides, bodyweight, and the year outside today's", () => {
    expect(liftReadout(point("2026-10-02", { weight_kg: 30, reps: 9, reps_left: 10, reps_right: 9 }), "2026-11-07")).toEqual([
      "30 × L10\u00a0R9",
      "2 Oct",
    ]);
    expect(liftReadout(point("2025-03-14", { reps: 12, is_bodyweight: true }), "2026-11-07")).toEqual(["BW × 12", "14 Mar 2025"]);
  });
});
