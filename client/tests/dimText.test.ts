import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { clientPath } from "./clientRoot";

const SRC = clientPath("src");

/** `dim` (2.8:1) is decoration only, anything read is `muted` or brighter. */
const ALLOWED: Record<string, { count: number; why: string }> = {
  "components/ui/Input.tsx": { count: 1, why: "placeholder: the label carries the meaning" },
  "features/gym/ExerciseSheet.tsx": { count: 1, why: "the previous or next arrow with nowhere to go: a disabled icon" },
  "features/nutrition/WeekStrip.tsx": { count: 1, why: "the — under a day with nothing logged" },
  "features/gym/MachineNote.tsx": { count: 1, why: "Save while it saves: a disabled button" },
  "features/year/DayPanel.tsx": { count: 3, why: "the — for no weigh-in or no food, and a day arrow with nowhere to go: a disabled icon" },
  "features/weight/PeriodList.tsx": { count: 1, why: "the — for no change, and for a week with nothing yet" },
  "features/weight/QuickWeighIn.tsx": { count: 1, why: "the 0.0 in an empty box, before any weigh-in" },
  "features/weight/WeightHeadline.tsx": { count: 1, why: "the — figure with no weigh-in in 7 days" },
  "features/insights/WeekRows.tsx": { count: 1, why: "the — figure for a row with nothing that week" },
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("dim text", () => {
  it("is used only for decoration, never for words to read", () => {
    const counts = Object.fromEntries(
      files(SRC)
        .map((f) => [relative(SRC, f).replaceAll("\\", "/"), (readFileSync(f, "utf8").match(/\btext-dim\b/g) ?? []).length] as const)
        .filter(([, n]) => n > 0),
    );
    const allowed = Object.fromEntries(Object.entries(ALLOWED).map(([f, a]) => [f, a.count]));
    expect(counts).toEqual(allowed);
  });
});
