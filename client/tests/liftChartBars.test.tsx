import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { LiftChartPoint } from "@dashboard/shared";

import { LiftChart } from "../src/features/weight/WeightChart";

const TODAY = "2026-11-07";
const day = (date: string, weight_kg: number, reps: number, isBest = false, is_bodyweight = false): LiftChartPoint => ({
  date,
  value: is_bodyweight ? reps : weight_kg,
  isBest,
  set: { date, weight_kg, reps, reps_left: null, reps_right: null, is_bodyweight },
});

const bars = (c: HTMLElement) => [...c.querySelectorAll("[data-bar]")];
const scale = (c: HTMLElement) => [...c.querySelectorAll("[data-scale]")].map((t) => t.textContent);
/** The fixed line over the chart, in full. */
const readout = (c: HTMLElement) => c.querySelector("p")!.textContent;
const barFills = (c: HTMLElement) => bars(c).map((p) => p.getAttribute("fill"));

// The user's ask: a rep gain at one weight must not look like a plateau.
describe("LiftChart's rep bars and readout", () => {
  const points = [day("2026-10-01", 60, 8, true), day("2026-10-08", 60, 9, true), day("2026-10-15", 60, 10, true)];

  it("names the latest day's exact set before anything is tapped", () => {
    const { container } = render(<LiftChart unit="kg" points={points} today={TODAY} />);
    expect(readout(container)).toBe("60 × 1015 Oct, new high");
  });

  it("draws a bar per day, the shown day's white and the rest muted", () => {
    const { container } = render(<LiftChart unit="kg" points={points} today={TODAY} />);
    expect(barFills(container)).toEqual(["var(--color-muted)", "var(--color-muted)", "var(--color-text)"]);
    // The positive complement: the weight line is there too.
    expect(container.querySelector("[data-line]")).not.toBeNull();
  });

  // From zero, so 10 reps stands 1.25 × as tall as 8, not a full strip against a sliver.
  it("draws bars in proportion to the reps", () => {
    const { container } = render(<LiftChart unit="kg" points={points} today={TODAY} />);
    const h = bars(container).map((b) => Number(b.getAttribute("height")));
    expect(h[1]! / h[0]!).toBeCloseTo(9 / 8, 2);
    expect(h[2]! / h[0]!).toBeCloseTo(10 / 8, 2);
  });

  // Why it is one chart: each bar sits under its own day's point, and the line stays clear of the bars.
  it("puts each bar under its day's point, below the line", () => {
    const climbing = [day("2026-10-01", 60, 8), day("2026-10-08", 60, 12), day("2026-10-15", 62.5, 6)];
    const { container } = render(<LiftChart unit="kg" points={climbing} today={TODAY} />);
    const dots = [...container.querySelectorAll("[data-dot]")];
    bars(container).forEach((b, i) => {
      const centre = Number(b.getAttribute("x")) + Number(b.getAttribute("width")) / 2;
      expect(Math.abs(centre - Number(dots[i]!.getAttribute("cx")))).toBeLessThan(1);
    });
    const lowestDot = Math.max(...dots.map((d) => Number(d.getAttribute("cy"))));
    const tallestBar = Math.min(...bars(container).map((b) => Number(b.getAttribute("y"))));
    expect(lowestDot).toBeLessThan(tallestBar);
  });

  // jsdom puts the chart at the page's left edge, so clientX is the x inside it.
  it("picks the day a tap lands on, and names its set", () => {
    const { container } = render(<LiftChart unit="kg" points={points} today={TODAY} />);
    fireEvent.pointerDown(screen.getByRole("slider"), { clientX: 40 });
    expect(readout(container)).toBe("60 × 81 Oct, new high");
    expect(barFills(container)).toEqual(["var(--color-text)", "var(--color-muted)", "var(--color-muted)"]);
    fireEvent.pointerDown(screen.getByRole("slider"), { clientX: 170 });
    expect(readout(container)).toBe("60 × 98 Oct, new high");
  });

  it("walks the days with the arrow keys", () => {
    const { container } = render(<LiftChart unit="kg" points={points} today={TODAY} />);
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" });
    expect(readout(container)).toBe("60 × 98 Oct, new high");
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuetext", "60 × 9, 8 Oct, new high");
  });

  const counts = (c: HTMLElement) => [...c.querySelectorAll<SVGTextElement>("[data-count]")];

  it("prints each day's reps over its bar, the picked day's in white", () => {
    const { container } = render(<LiftChart unit="kg" points={points} today={TODAY} />);
    expect(counts(container).map((t) => t.textContent)).toEqual(["8", "9", "10"]);
    expect(counts(container).map((t) => t.getAttribute("fill"))).toEqual([
      "var(--color-muted)",
      "var(--color-muted)",
      "var(--color-text)",
    ]);
    // Each sits over its own bar.
    bars(container).forEach((b, i) => {
      const centre = Number(b.getAttribute("x")) + Number(b.getAttribute("width")) / 2;
      expect(Math.abs(Number(counts(container)[i]!.getAttribute("x")) - centre)).toBeLessThan(1);
      expect(Number(counts(container)[i]!.getAttribute("y"))).toBeLessThan(Number(b.getAttribute("y")));
    });
  });

  // 40 days in 320 px is 8 px a column: the counts would run together.
  it("keeps only the picked day's count when the chart is crowded", () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      day(`2026-0${8 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, "0")}`, 60, 8 + (i % 3)),
    );
    const { container } = render(<LiftChart unit="kg" points={many} today={TODAY} />);
    expect(counts(container).map((t) => t.textContent)).toEqual([String(8 + (39 % 3))]);
  });

  // The counts stand in the gap between bars and line; the tight case is the lightest day with the most reps.
  it("keeps the line clear of the counts", () => {
    const tight = [day("2026-10-01", 60, 12), day("2026-10-08", 62.5, 8), day("2026-10-15", 65, 6)];
    const { container } = render(<LiftChart unit="kg" points={tight} today={TODAY} />);
    const lowestDot = Math.max(...[...container.querySelectorAll("[data-dot]")].map((d) => Number(d.getAttribute("cy")) + Number(d.getAttribute("r"))));
    // y is the text's baseline; at 13 px its top is ~10 px above.
    const highestCountTop = Math.min(...counts(container).map((t) => Number(t.getAttribute("y")) - 10));
    expect(lowestDot).toBeLessThan(highestCountTop);
  });

  it("draws added weight as a line over the reps, from plain bodyweight at 0", () => {
    const bw = (date: string, kg: number, reps: number) => ({ ...day(date, kg, reps, true, true), value: kg });
    const { container } = render(<LiftChart unit="added" points={[bw("2026-10-01", 0, 12), bw("2026-10-08", 10, 5)]} today={TODAY} />);
    expect(container.querySelector("[data-line]")).not.toBeNull();
    expect(barFills(container)).toHaveLength(2);
    expect(screen.getByText("added kg")).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /^Most added weight and its reps/ })).toBeInTheDocument();
    expect(readout(container)).toBe("BW+10 × 58 Oct, new high");
    expect(scale(container)).toEqual(["10", "0"]);
  });

  // Directly under "Best, 60 × 10, 15 Oct" it said the same again.
  it("says a day already named above only once it is picked", () => {
    const { container } = render(<LiftChart unit="kg" points={points} today={TODAY} best="2026-10-15" />);
    expect(container.querySelector("p")).toHaveClass("invisible");
    fireEvent.keyDown(screen.getByRole("slider"), { key: "End" });
    expect(container.querySelector("p")).not.toHaveClass("invisible");
    expect(readout(container)).toBe("60 × 1015 Oct, new high");
  });

  // Reps are the height of the ground here, so a bar for them as well would say it twice.
  it("draws a bodyweight-only lift as its reps climbing, named at both ends", () => {
    const bw = [day("2026-10-01", 0, 10, true, true), day("2026-10-08", 0, 12, true, true)];
    const { container } = render(<LiftChart unit="reps" points={bw} today={TODAY} />);
    expect(container.querySelector("[data-line]")).not.toBeNull();
    expect(bars(container)).toHaveLength(0);
    expect(scale(container)).toEqual(["12", "10"]);
    const [first, last] = [...container.querySelectorAll("[data-dot]")].map((d) => Number(d.getAttribute("cy")));
    expect(last).toBeLessThan(first!);
    expect(readout(container)).toBe("BW × 128 Oct, new high");
  });
});
