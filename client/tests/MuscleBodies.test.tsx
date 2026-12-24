import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { MUSCLES, type Muscle } from "@dashboard/shared";
import { MuscleBodies } from "../src/features/gym/muscles/MuscleBodies";
import { StandInLand } from "../src/land/LandProvider";

const sets = (some: Partial<Record<Muscle, number>>) => Object.fromEntries(MUSCLES.map((m) => [m, some[m] ?? 0])) as Record<Muscle, number>;
const body = (some: Partial<Record<Muscle, number>>) => (
  <StandInLand>
    <MuscleBodies sex="male" sets={sets(some)} w={353} h={305} middle={{ front: 90, back: 260 }} onTap={() => {}} />
  </StandInLand>
);

// jsdom has no canvas, so elsewhere nothing is drawn, and nothing would say that the lines never reached the screen.
beforeEach(() => {
  vi.stubGlobal("Path2D", class { addPath() {} });
  vi.stubGlobal("DOMMatrix", class {});
  const nothing = () => {};
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    { scale: nothing, translate: nothing, fill: nothing, beginPath: nothing, moveTo: nothing, lineTo: nothing, quadraticCurveTo: nothing, stroke: nothing } as never,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the lines on the body", () => {
  it("reach the screen, one drawing a side, and new figures take the place of the old", async () => {
    const { container, rerender } = render(body({ chest: 9, lats: 15 }));
    const drawings = () => [...container.querySelectorAll("canvas")];
    await vi.waitFor(() => expect(drawings()).toHaveLength(2));
    const before = drawings();
    // Each lies under its own side of the outlines.
    expect(before.map((c) => parseFloat(c.parentElement!.style.left)).sort((a, b) => a - b)).toEqual([expect.closeTo(90 - before[0]!.width / 2, 0), expect.closeTo(260 - before[1]!.width / 2, 0)]);
    rerender(body({ chest: 3 }));
    await vi.waitFor(() => expect(drawings().some((c) => before.includes(c))).toBe(false));
    expect(drawings()).toHaveLength(2);
  });
});
