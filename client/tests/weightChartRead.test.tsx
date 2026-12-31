import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { rollingAverage } from "@dashboard/shared";
import { WeightChart, type ChartPoint } from "../src/features/weight/WeightChart";

const TODAY = "2026-10-31";
const POINTS: ChartPoint[] = [
  { date: "2026-10-02", kg: 82 },
  { date: "2026-10-04", kg: 81.6, note: "after a run" },
  { date: "2026-10-20", kg: 80.4 },
  { date: "2026-10-31", kg: 80 },
];
const chart = (goalKg: number | null = null, points = POINTS, start = "2026-10-01") => (
  <WeightChart points={points} line={rollingAverage(points)} start={start} today={TODAY} goalKg={goalKg} span="1 month" weekly />
);
const slider = () => screen.getByRole("slider", { name: "Weight over 1 month: 4 weigh-ins and their 7-day average" });
const press = (key: string) => fireEvent.keyDown(slider(), { key });

// jsdom lays nothing out, so the chart draws at its first size: 390 px wide, starting at the page's left edge.
describe("reading the weight chart", () => {
  it("names the day nearest the finger, its average and its note", () => {
    const { container } = render(chart());
    expect(screen.queryByText("80.0 kg")).toBeNull();
    fireEvent.pointerDown(slider(), { clientX: 45 });
    expect(screen.getByText("81.6 kg")).toBeInTheDocument();
    expect(screen.getByText(/Oct.*, average 81\.8$/)).toBeInTheDocument();
    // A long note wraps and stops at two lines rather than covering the chart.
    expect(screen.getByText("after a run").className).toMatch(/line-clamp-2.*wrap-anywhere/);
    expect(container.querySelector("[data-read]")).not.toBeNull();
  });

  it("walks the days with the arrow keys, from the newest, and stops at both ends", () => {
    render(chart());
    press("ArrowLeft");
    expect(slider()).toHaveAttribute("aria-valuetext", expect.stringMatching(/^80\.0 kg, .*average 80\.0/));
    press("ArrowRight");
    expect(slider()).toHaveAttribute("aria-valuenow", "4");
    press("Home");
    expect(slider()).toHaveAttribute("aria-valuetext", expect.stringMatching(/^82\.0 kg/));
    press("ArrowLeft");
    expect(slider()).toHaveAttribute("aria-valuenow", "1");
    // Alt and Right is the browser's.
    expect(fireEvent.keyDown(slider(), { key: "ArrowRight", altKey: true })).toBe(true);
    expect(slider()).toHaveAttribute("aria-valuenow", "1");
  });

  it("lets go of the day when a mouse leaves, and keeps it when a finger lifts", () => {
    render(chart());
    fireEvent.pointerDown(slider(), { clientX: 380 });
    fireEvent.pointerLeave(slider(), { pointerType: "touch" });
    expect(screen.getByText("80.0 kg")).toBeInTheDocument();
    fireEvent.pointerLeave(slider(), { pointerType: "mouse" });
    expect(screen.queryByText("80.0 kg")).toBeNull();
  });

  it("lets go of the day when the range changes", () => {
    const { rerender } = render(chart());
    press("End");
    expect(screen.getByText("80.0 kg")).toBeInTheDocument();
    rerender(chart(null, POINTS, "2026-09-30"));
    expect(screen.queryByText("80.0 kg")).toBeNull();
  });

  it("breaks the line over more than 7 days, rings the newest, and flags a day with a note", () => {
    const { container } = render(chart());
    // Two days joined, then two on their own: 16 and 11 days after the one before.
    expect(container.querySelectorAll("[data-line]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-lone]")).toHaveLength(2);
    expect(container.querySelectorAll('[data-dot="latest"]')).toHaveLength(1);
    expect(container.querySelectorAll("[data-flag]")).toHaveLength(1);
  });

  // Past the plot it ran into the scale's figures.
  it("flies the last day's flag back over the chart", () => {
    const noted = POINTS.map((p, i) => (i === POINTS.length - 1 ? { ...p, note: "after a flight" } : p));
    const { container } = render(chart(null, noted));
    const [first, last] = [...container.querySelectorAll("[data-flag]")].map((f) => f.getAttribute("d"));
    expect(first).toMatch(/v-16h9/);
    expect(last).toMatch(/v-16h-9/);
  });

  it("draws a goal inside the range, and only names one outside it", () => {
    const { container, rerender } = render(chart(81));
    expect(container.querySelector("[data-goal]")).not.toBeNull();
    expect(screen.getByText("Goal 81 kg")).toBeInTheDocument();
    rerender(chart(76));
    expect(container.querySelector("[data-goal]")).toBeNull();
    expect(screen.getByText("Goal 76 kg ↓")).toBeInTheDocument();
  });

  it("says so when the range has none", () => {
    render(chart(null, [{ date: "2026-08-01", kg: 82 }]));
    expect(screen.getByText("No weigh-ins in this range")).toBeInTheDocument();
  });
});
