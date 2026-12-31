import { describe, it, expect } from "vitest";
import { LIMITS } from "@dashboard/shared";
import { kg1, n0, numberIn, parseDecimal, plural, refusal } from "../src/lib/number";

describe("a typed number against its limits", () => {
  it("takes what the server takes, to the edge", () => {
    expect(numberIn("500", LIMITS.setKg)).toBe(500);
    expect(numberIn("0", LIMITS.setKg)).toBe(0);
    expect(numberIn("22,5", LIMITS.setKg)).toBe(22.5);
    expect(numberIn("0.1", LIMITS.bodyKg)).toBe(0.1);
    expect(numberIn("200", LIMITS.reps)).toBe(200);
  });

  it("refuses the rest", () => {
    expect(numberIn("500.5", LIMITS.setKg)).toBeNull();
    expect(numberIn("-1", LIMITS.setKg)).toBeNull();
    expect(numberIn("0", LIMITS.bodyKg)).toBeNull();
    expect(numberIn("8.5", LIMITS.reps)).toBeNull();
    expect(numberIn("", LIMITS.setKg)).toBeNull();
    expect(numberIn("80kg", LIMITS.setKg)).toBeNull();
  });

  it("says why, with the unit", () => {
    expect(refusal("501", LIMITS.setKg, "kg")).toBe("Up to 500 kg");
    expect(refusal("12000", LIMITS.targetKcal, "kcal")).toBe("Up to 10,000 kcal");
    expect(refusal("-1", LIMITS.setKg)).toBe("0 or more");
    expect(refusal("-1", LIMITS.bodyKg)).toBe("Above 0");
    expect(refusal("0", LIMITS.reps)).toBe("1 or more");
    expect(refusal("8.5", LIMITS.reps)).toBe("Whole numbers only");
    expect(refusal("80kg", LIMITS.setKg)).toBe("Numbers only");
  });

  it("says nothing of a good number, an empty box, or a 0 that may be the start of 0.5", () => {
    expect(refusal("80", LIMITS.setKg)).toBeUndefined();
    expect(refusal(" ", LIMITS.setKg)).toBeUndefined();
    expect(refusal("0", LIMITS.bodyKg)).toBeUndefined();
  });
});

describe("a typed comma", () => {
  // The app writes 1,650, and typed back into a box that was 1.65.
  it("marks thousands before three figures, as the app writes them", () => {
    expect(["1,650", "12,500", "1,650.5", "1,234,567"].map(parseDecimal)).toEqual([1650, 12500, 1650.5, 1234567]);
  });

  it("is a decimal point anywhere else", () => {
    expect(["1,5", "80,1", "0,125", "1,65", ",5"].map(parseDecimal)).toEqual([1.5, 80.1, 0.125, 1.65, 0.5]);
  });

  it("isn't taken twice as a decimal", () => {
    expect(parseDecimal("1,5,5")).toBeNull();
    expect(["0x50", "1e3", "", "Infinity"].map(parseDecimal)).toEqual([null, null, null, null]);
  });
});

// 80.05 was 80.0 in the list and 80.1 as its own week's average.
describe("kg1", () => {
  it("rounds half up, as the averages do, and keeps one decimal", () => {
    expect([kg1(80.05), kg1(79), kg1(82.25), kg1(81.949)]).toEqual(["80.1", "79.0", "82.3", "81.9"]);
  });
});

describe("plural", () => {
  it("has one of something and many of the rest", () => {
    expect([plural(1, "set"), plural(0, "set"), plural(2, "entry", "entries")]).toEqual(["1 set", "0 sets", "2 entries"]);
  });
});

// A food said 1650 beside a meal that said 1,650.
describe("n0", () => {
  it("rounds, and puts a comma in thousands, whatever the browser's language", () => {
    expect([n0(1650.4), n0(999.5), n0(82), n0(0)]).toEqual(["1,650", "1,000", "82", "0"]);
  });
});
