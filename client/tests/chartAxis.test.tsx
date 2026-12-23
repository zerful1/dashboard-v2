import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { rollingAverage } from "@dashboard/shared";

import { LiftChart, WeightChart, wholeTicks } from "../src/features/weight/WeightChart";

/** The Y axis's labels, bottom to top, as the chart draws them. */
const yLabels = (c: HTMLElement) =>
  [...c.querySelectorAll("[data-scale]")]
    .sort((a, b) => Number(b.getAttribute("y")) - Number(a.getAttribute("y")))
    .map((t) => Number(t.textContent));

function lift(values: number[]) {
  const points = values.map((value, i) => {
    const date = `2026-10-${String(i + 1).padStart(2, "0")}`;
    const set = { date, weight_kg: value, reps: 8, reps_left: null, reps_right: null, is_bodyweight: false };
    return { date, value, isBest: false, set };
  });
  return yLabels(render(<LiftChart unit="kg" points={points} today="2026-10-31" />).container);
}

function weight(kgs: number[]) {
  const points = kgs.map((kg, i) => ({ date: `2026-10-${String(i + 10).padStart(2, "0")}`, kg }));
  const { container } = render(
    <WeightChart points={points} line={rollingAverage(points)} start="2026-10-01" today="2026-10-31"
      goalKg={null} span="1 month" weekly />,
  );
  return yLabels(container);
}

const ends = (labels: number[]) => [labels[0], labels[labels.length - 1]];

// The axis ends at the whole numbers just outside the data.
describe("chart Y axes end at the data", () => {
  it("weight: 81.6 to 84.2 kg runs 81 to 85", () => {
    expect(ends(weight([84.2, 83.9, 83.5, 83.1, 82.8, 82.4, 82.0, 81.6]))).toEqual([81, 85]);
  });

  // A lift names its own lightest and heaviest, not round numbers near them: 107.5 is a weight that was lifted.
  it("lift: 100 to 107.5 kg is labelled 100 and 107.5", () => {
    expect(lift([100, 102.5, 105, 107.5])).toEqual([100, 107.5]);
  });

  it("lift: a converted weight is labelled to one decimal, so it fits the margin", () => {
    expect(lift([88.6667, 128.7])).toEqual([88.7, 128.7]);
  });

  it("lift: a flat line has one label, not two on top of each other", () => {
    expect(lift([100, 100])).toEqual([100]);
  });
});

describe("wholeTicks", () => {
  it("labels every whole kilo of a short range", () => {
    expect(wholeTicks(81, 85, 6)).toEqual([81, 82, 83, 84, 85]);
  });

  it("widens its steps for a long range, keeps both ends, and crowds neither", () => {
    expect(wholeTicks(71, 96, 6)).toEqual([71, 75, 80, 85, 90, 96]);
    expect(wholeTicks(79, 101, 6)).toEqual([79, 85, 90, 95, 101]);
  });
});
