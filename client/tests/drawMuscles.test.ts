import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MUSCLES, type Muscle } from "@dashboard/shared";
import { landFrom } from "../src/land/field";
import { BODIES, depthIn, ringsOf, TALL } from "../src/features/gym/muscles/body";
import { look, muscleDrawing } from "../src/features/gym/muscles/drawMuscles";

const land = landFrom([], "2026-12-24");
const TALL_PX = 305;
const k = TALL_PX / TALL;
const sets = (some: Partial<Record<Muscle, number>>) => Object.fromEntries(MUSCLES.map((m) => [m, some[m] ?? 0])) as Record<Muscle, number>;

/** One colour's lines: where each began and ended. */
interface Stroke {
  colour: string;
  lines: { from: [number, number]; to: [number, number] }[];
}

/** jsdom has no canvas, so this one only writes down what is drawn on it. */
function drawn(side: "front" | "back", worked: Partial<Record<Muscle, number>>): Stroke[] {
  const strokes: Stroke[] = [];
  let lines: Stroke["lines"] = [];
  const ctx = {
    strokeStyle: "",
    scale() {}, translate() {}, fill() {}, quadraticCurveTo() {},
    beginPath: () => (lines = []),
    moveTo: (x: number, y: number) => lines.push({ from: [x, y], to: [x, y] }),
    lineTo: (x: number, y: number) => (lines.at(-1)!.to = [x, y]),
    stroke: () => strokes.push({ colour: ctx.strokeStyle, lines }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  expect(muscleDrawing("male", side, land, TALL_PX)(sets(worked))).toBeInstanceOf(HTMLCanvasElement);
  return strokes;
}

/** How far in from a muscle's edge a point on the drawing is, in px. */
const inside = (side: "front" | "back", muscle: Muscle, [x, y]: [number, number]) =>
  Math.max(...BODIES.male[side].shapes.filter(([m]) => m === muscle).flatMap(([, d]) => ringsOf(d)).map((ring) => depthIn(ring, x / k, y / k) * k));

beforeEach(() => {
  vi.stubGlobal("Path2D", class { addPath() {} });
  vi.stubGlobal("DOMMatrix", class {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("how a muscle's lines look", () => {
  it("is closer and whiter the more sets it had, up to a full week", () => {
    const steps = [0.25, 1, 3, 6, 10, 15].map(look);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.gap).toBeLessThan(steps[i - 1]!.gap);
      expect(steps[i]!.white).toBeGreaterThan(steps[i - 1]!.white);
    }
    expect(look(15)).toEqual({ gap: 4, white: 255 });
    expect(look(40)).toEqual(look(15));
  });
});

describe("drawing the muscles", () => {
  it("fills the ones that had a set, and no other", () => {
    // Lats are on the back.
    const strokes = drawn("front", { chest: 15, quads: 2, lats: 9 });
    expect(strokes.map((s) => s.colour)).toEqual(["rgb(255 255 255)", `rgb(${look(2).white} ${look(2).white} ${look(2).white})`]);
    for (const { lines } of strokes) expect(lines.length).toBeGreaterThan(4);
    expect(drawn("front", { lats: 9 })).toEqual([]);
  });

  it("draws more lines for more sets", () => {
    const [few] = drawn("back", { lats: 2 });
    const [many] = drawn("back", { lats: 15 });
    expect(many!.lines.length).toBeGreaterThan(few!.lines.length * 1.6);
  });

  // They are cut there one by one, in place of a clip.
  it.each(["front", "back"] as const)("ends every line at its muscle's edge, on the %s", (side) => {
    for (const muscle of new Set(BODIES.male[side].shapes.map(([m]) => m))) {
      const [stroke] = drawn(side, { [muscle]: 8 });
      expect([muscle, stroke?.lines.length ?? 0]).not.toEqual([muscle, 0]);
      const out = stroke!.lines.flatMap((l) => [l.from, l.to]).filter((p) => inside(side, muscle, p) < -0.6);
      expect([muscle, out]).toEqual([muscle, []]);
    }
  });
});
