import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import type { AveragePoint } from "@dashboard/shared";
import { WeightSparkline } from "../src/features/weight/WeightChart";

const av = (date: string, kg: number, gapBefore = false): AveragePoint => ({ date, kg, gapBefore });

describe("WeightSparkline", () => {
  it("draws a lone point after a gap as a dot, where a line has nothing to join", () => {
    const { container } = render(
      <WeightSparkline line={[av("2026-09-01", 80), av("2026-09-02", 80.4), av("2026-09-20", 81, true)]} />,
    );
    // The line is the first two days: it stops at the gap rather than crossing it.
    expect(container.querySelector("[data-line]")!.getAttribute("d")!.match(/[ML]/g)).toEqual(["M", "L"]);
    expect(container.querySelectorAll("[data-lone]")).toHaveLength(1);
  });

  it("draws an unbroken line with no dots", () => {
    const { container } = render(
      <WeightSparkline line={[av("2026-09-01", 80), av("2026-09-02", 80.4), av("2026-09-03", 80.1)]} />,
    );
    expect(container.querySelector("[data-line]")).not.toBeNull();
    expect(container.querySelectorAll("[data-lone]")).toHaveLength(0);
  });
});
