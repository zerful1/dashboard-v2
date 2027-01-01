import { describe, it, expect } from "vitest";
import { svgPath } from "../src/lib/svgPath";

describe("svgPath", () => {
  it("runs through the points in turn, to a tenth of a pixel", () => {
    expect(svgPath([[0, 0], [10.25, 3], [4, 8.04]])).toBe("M0.0 0.0L10.3 3.0L4.0 8.0");
  });
  it("draws nothing for no point or one", () => {
    expect(svgPath([])).toBe("");
    expect(svgPath([[5, 5]])).toBe("");
  });
});
