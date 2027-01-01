import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { clientPath } from "./clientRoot";

const SRC = clientPath("src");

/** Where a SOLID white fill may appear, and why; anything else filled white reads as a second action. */
const ALLOWED: Record<string, string> = {
  "components/ui/Button.tsx": "the primary variant (Button, and buttonClass on a Link): the one action",
  "components/ui/Tick.tsx": "the done mark: a white circle once done (the habit tick on Today)",
  "features/home/WorkoutSection.tsx": "the dot of an exercise with a set logged: a small done mark",
  "features/home/WeekLine.tsx": "week dots: small done marks",
  "features/home/Node.tsx": "a passed stop on the day's road: a done mark; the 'here' stop: identity chrome, where you are",
  "features/gym/ExerciseRow.tsx": "a done stop on the day's road",
  "features/gym/DayPickerSheet.tsx": "the chosen training day's stop: where you are on the split's road",
  "features/gym/SplitEditorSheet.tsx": "the week's training days, against hollow rest days: small marks",
  "features/gym/TrainingGrid.tsx": "trained days on History's grid: small done marks",
  "features/habits/HabitRow.tsx": "the road between done days: a done mark",
  "features/habits/HabitMonthSheet.tsx": "habit ticks on the month view",
  "layout/Trail.tsx": "the current page's dot on the trail: identity chrome",
  "layout/TrailHeader.tsx": "the current place's dot in the header: identity chrome",
  "features/nutrition/WeekStrip.tsx": "the bars' fill (data ink) and the protein dot (a small done mark)",
  "features/weight/PeriodList.tsx": "week dots: small done marks",
  "features/insights/WeekStrips.tsx": "days trained (small done marks) and the food bars' fill (data ink)",
  "features/insights/GoalsSection.tsx": "each goal's progress bar: data ink",
  "features/year/flight/Flight.tsx": "the head of a record's pole on the land: data ink",
};

/** A solid white fill; `text` and `white` are white too. */
const SOLID_WHITE = /\bbg-(?:accent|text|white)(?![/\w-])/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    // .ts too: a class string can live in a helper as easily as in a component.
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("the accent rule", () => {
  it("recognises every solid white fill, and not a tint", () => {
    for (const c of ["bg-accent", "bg-text", "bg-white", "hover:bg-accent", 'cn("x", "bg-white")']) {
      expect(SOLID_WHITE.test(c), c).toBe(true);
    }
    for (const c of ["bg-accent/10", "hover:bg-accent/5", "bg-text-muted", "bg-raised"]) {
      expect(SOLID_WHITE.test(c), c).toBe(false);
    }
  });

  it("fills white only the one action, done marks, data ink and identity chrome", () => {
    const found = files(SRC)
      .filter((f) => SOLID_WHITE.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f).replaceAll("\\", "/"));
    expect(found.filter((f) => !(f in ALLOWED))).toEqual([]);
    // A file that lost its white fill leaves the list, or it could take one back unnoticed.
    expect(Object.keys(ALLOWED).filter((f) => !found.includes(f))).toEqual([]);
  });

  // The positive complement: a pattern that matched nothing would pass above.
  it("does find the primary button's fill", () => {
    expect(readFileSync(join(SRC, "components/ui/Button.tsx"), "utf8")).toMatch(SOLID_WHITE);
  });
});
