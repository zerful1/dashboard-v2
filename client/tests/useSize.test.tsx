import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { rollingAverage } from "@dashboard/shared";
import { LiftChart, WeightChart, type ChartPoint } from "../src/features/weight/WeightChart";

/* jsdom lays nothing out, so a size is given to it here. */
let width = 800;
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 400 });
});
afterEach(() => {
  // The real ones live on Element.prototype.
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
});

const POINTS: ChartPoint[] = [
  { date: "2026-06-02", kg: 82 },
  { date: "2026-06-04", kg: 81 },
];
const chart = (start: string) => (
  <WeightChart points={POINTS} line={rollingAverage(POINTS)} start={start} today="2026-10-31" goalKg={null} span="3 months" weekly={false} />
);
const drawnWidth = (c: HTMLElement) => c.querySelector("[role=slider] svg")!.getAttribute("width");

describe("a chart that was not there at first", () => {
  it("is measured when a range with weigh-ins is chosen", () => {
    width = 800;
    const { container, rerender } = render(chart("2026-08-01"));
    expect(screen.getByText("No weigh-ins in this range.")).toBeInTheDocument();
    rerender(chart("2026-06-01"));
    expect(drawnWidth(container)).toBe("800");
  });

  it("is measured again when it comes back after an empty range", () => {
    width = 800;
    const { container, rerender } = render(chart("2026-06-01"));
    expect(drawnWidth(container)).toBe("800");
    rerender(chart("2026-08-01"));
    width = 600;
    rerender(chart("2026-06-01"));
    expect(drawnWidth(container)).toBe("600");
  });

  it("measures a lift chart once it has enough sessions", () => {
    width = 800;
    const at = (date: string) => ({
      date,
      value: 60,
      isBest: false,
      set: { date, weight_kg: 60, reps: 8, reps_left: null, reps_right: null, is_bodyweight: false },
    });
    const { container, rerender } = render(<LiftChart unit="kg" points={[at("2026-10-01")]} today="2026-10-31" />);
    rerender(<LiftChart unit="kg" points={[at("2026-10-01"), at("2026-10-08")]} today="2026-10-31" />);
    expect(drawnWidth(container)).toBe("800");
  });
});
