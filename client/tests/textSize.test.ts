import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { clientPath } from "./clientRoot";

/** Where words stand in room of a fixed size: larger, they would run into each other or off it. */
const DRAWN: Record<string, string> = {
  "features/gym/PlateSleeve.tsx": "each plate's weight, under the plate",
  "features/gym/TrainingGrid.tsx": "the weekdays and months round the grid",
  "features/gym/muscles/WeekStacks.tsx": "each week's sets, on its stack",
  "features/habits/HabitMonthSheet.tsx": "the days in their circles",
  "features/habits/HabitRow.tsx": "a letter under each day of the road",
  "features/habits/HabitsPage.tsx": "a month of days across a desktop",
  "features/insights/WeekStrips.tsx": "a letter under each day of the week",
  "features/nutrition/WeekStrip.tsx": "a figure and a date on each bar",
  "features/weight/WeightChart.tsx": "the chart's own words",
  "features/year/Maps.tsx": "the months down the map's edge",
  "features/year/YearScreen.tsx": "the weekdays along the map's top",
  "features/year/flight/Flight.tsx": "the names in the land",
  "layout/Trail.tsx": "seven names across a phone",
};

describe("the size of words", () => {
  // Someone with large text set in the browser got larger buttons with the same small words in them.
  it("follows the size set in the browser, but for words inside a drawing", () => {
    const src = clientPath("src");
    const fixed = readdirSync(src, { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => /\.tsx?$/.test(file) && /text-\[(?:(?:1?\d|2[0-8])(?:\.\d+)?px\]|min\(1?\d(?:\.\d+)?px,)/.test(readFileSync(`${src}/${file}`, "utf8")));
    expect(fixed.sort()).toEqual(Object.keys(DRAWN).sort());
  });

  it("starts from the page's own, set in rem", () => {
    const css = readFileSync(clientPath("src/styles.css"), "utf8");
    expect(css).toMatch(/\n {2}body \{[^}]*font-size: 0\.9375rem;/);
    expect(css).toMatch(/@utility block-action \{[^}]*font-size: 1\.0625rem;/);
    // At least 16px, or iOS zooms the page to a box that is tapped.
    expect(css).toMatch(/textarea \{\s*font-size: max\(16px, 1rem\);/);
  });
});
