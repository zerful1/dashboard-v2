import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isShort } from "../src/land/PlaceName";
import { clientPath } from "./clientRoot";

// Written in three places, as CSS has no names for a screen's size: the `short` variant, :root's own query, and isShort.
describe("a desktop window with little height", () => {
  it("is the same window for the styles and for what is measured in code", () => {
    const heights = [...readFileSync(clientPath("src/styles.css"), "utf8").matchAll(/\(width >= 64rem\) and \(height <= (\d+)px\)/g)].map((m) => Number(m[1]));
    expect(heights).toHaveLength(2);
    for (const h of heights) {
      expect(isShort({ w: 1280, h })).toBe(true);
      expect(isShort({ w: 1280, h: h + 1 })).toBe(false);
    }
  });
});
