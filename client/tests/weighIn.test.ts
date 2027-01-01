import { describe, it, expect } from "vitest";
import { parseWeighIn } from "../src/features/weight/weighIn";

// The one rule for a typed weigh-in, shared by the Weight page and Home.
describe("parseWeighIn", () => {
  it("reads a weight", () => {
    expect(parseWeighIn("80.6")).toBe(80.6);
    expect(parseWeighIn(" 82 ")).toBe(82);
  });
  it("reads a comma as the decimal point", () => {
    expect(parseWeighIn("80,4")).toBe(80.4);
  });
  it("refuses a number with words after it, rather than cutting them off", () => {
    expect(parseWeighIn("80.4kg")).toBeNull();
    expect(parseWeighIn("80,4,1")).toBeNull();
  });
  it("refuses what cannot be a body weight", () => {
    for (const raw of ["", "abc", "0", "-3", "500.1", "1000"]) expect(parseWeighIn(raw), raw).toBeNull();
    // As far as the server goes, and no further.
    expect(parseWeighIn("500")).toBe(500);
  });
});
