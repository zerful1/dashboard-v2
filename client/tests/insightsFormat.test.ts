import { describe, it, expect } from "vitest";
import { lastFullWeek, percentChange, signed } from "../src/features/insights/format";

describe("insights formatting", () => {
  it("finds the last full week from any day of this one", () => {
    expect(lastFullWeek("2026-10-03")).toBe("2026-09-21"); // a Saturday
    expect(lastFullWeek("2026-09-28")).toBe("2026-09-21"); // a Monday
  });

  it("signs changes with a real minus, and leaves zero unsigned", () => {
    expect(signed(0.8, 1)).toBe("+0.8");
    expect(signed(-0.44, 1)).toBe("−0.4");
    expect(signed(0, 1)).toBe("0.0");
  });

  it("gives a percent change only when there is something to compare with", () => {
    expect(percentChange(106, 100)).toBe("+6%");
    expect(percentChange(90, 100)).toBe("−10%");
    expect(percentChange(50, 0)).toBeNull();
    // No change when either week is 0: a bodyweight-only week has 0 kg of volume.
    expect(percentChange(0, 100)).toBeNull();
  });
});
