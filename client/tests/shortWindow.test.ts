import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isLow, isShort } from "../src/land/PlaceName";
import { clientPath } from "./clientRoot";

// Written more than once, as CSS has no names for a screen's size: the variants, :root's own query, isShort and isLow.
describe("a desktop window with little height", () => {
  it("is the same window for the styles and for what is measured in code", () => {
    const css = readFileSync(clientPath("src/styles.css"), "utf8");
    const heights = [...css.matchAll(/(?:@custom-variant (\w+) \()?@media \(width >= 64rem\) and \(height <= (\d+)px\)/g)].map((m) => [m[1] ?? "root", Number(m[2])] as const);
    // Each overrules the one before it, so they go from the tallest window to the lowest.
    expect(heights.map(([name]) => name)).toEqual(["snug", "short", "low", "root"]);
    const { short, low, root } = Object.fromEntries(heights);
    expect(root).toBe(short);
    for (const [h, is] of [[short!, isShort], [low!, isLow]] as const) {
      expect(is({ w: 1280, h })).toBe(true);
      expect(is({ w: 1280, h: h + 1 })).toBe(false);
    }
  });
});
