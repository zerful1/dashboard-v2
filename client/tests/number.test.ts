import { describe, it, expect } from "vitest";
import { LIMITS } from "@dashboard/shared";
import { n0, numberIn, refusal } from "../src/lib/number";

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

// A food said 1650 beside a meal that said 1,650.
describe("n0", () => {
  it("rounds, and puts a comma in thousands, whatever the browser's language", () => {
    expect([n0(1650.4), n0(999.5), n0(82), n0(0)]).toEqual(["1,650", "1,000", "82", "0"]);
  });
});
