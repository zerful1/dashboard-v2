import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { clientPath } from "./clientRoot";

const CSS = readFileSync(clientPath("src/styles.css"), "utf8");
const CHARTS = readFileSync(clientPath("src/features/weight/WeightChart.tsx"), "utf8");

/** A chart is read with the arrow keys, so it takes focus; :focus-visible keeps the box for the keyboard alone. */
describe("the chart's focus outline", () => {
  it("is drawn for keyboard focus, by the rule every control shares", () => {
    expect(CSS).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-accent\)/);
    expect(CSS).not.toMatch(/(?<!-visible|-within):focus\s*\{/);
  });

  it("is never taken away from a chart that can be focused", () => {
    expect(CHARTS.match(/tabIndex=\{0\}/g)).toHaveLength(2);
    expect(CHARTS).not.toMatch(/outline-(none|hidden)/);
  });
});
