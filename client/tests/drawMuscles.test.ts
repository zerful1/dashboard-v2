import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MUSCLES, type Muscle, type Sex } from "@dashboard/shared";
import { landFrom } from "../src/land/field";
import { BODIES, depthIn, ringsOf, TALL } from "../src/features/gym/muscles/body";
import { look, muscleDrawing } from "../src/features/gym/muscles/drawMuscles";

const land = landFrom([], "2026-12-24");
const TALL_PX = 305;
const k = TALL_PX / TALL;
const sets = (some: Partial<Record<Muscle, number>>) => Object.fromEntries(MUSCLES.map((m) => [m, some[m] ?? 0])) as Record<Muscle, number>;

/** One colour's lines: where each began and ended, and how long it is. */
interface Stroke {
  colour: string;
  lines: { from: [number, number]; to: [number, number]; long: number }[];
}

/** jsdom has no canvas, so this one only writes down what is drawn on it. */
function drawn(side: "front" | "back", worked: Partial<Record<Muscle, number>>, sex: Sex = "male"): Stroke[] {
  const strokes: Stroke[] = [];
  let lines: Stroke["lines"] = [];
  const on = (x: number, y: number) => {
    const line = lines.at(-1)!;
    line.long += Math.hypot(x - line.to[0], y - line.to[1]);
    line.to = [x, y];
  };
  const ctx = {
    strokeStyle: "",
    scale() {}, translate() {}, fill() {},
    beginPath: () => (lines = []),
    moveTo: (x: number, y: number) => lines.push({ from: [x, y], to: [x, y], long: 0 }),
    // Each bends at a point of the line.
    quadraticCurveTo: on,
    lineTo: on,
    stroke: () => strokes.push({ colour: ctx.strokeStyle, lines }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  expect(muscleDrawing(sex, side, land, TALL_PX)(sets(worked))).toBeInstanceOf(HTMLCanvasElement);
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
  it("is closer, wider and whiter the more sets it had, up to a full week", () => {
    const steps = [0.25, 1, 3, 6, 10, 15].map(look);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.gap).toBeLessThan(steps[i - 1]!.gap);
      expect(steps[i]!.wide).toBeGreaterThan(steps[i - 1]!.wide);
      expect(steps[i]!.white).toBeGreaterThan(steps[i - 1]!.white);
    }
    expect(look(15).white).toBe(255);
    // Any wider and the lines would run together.
    expect(look(15).wide).toBeLessThan(look(15).gap * 0.6);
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

  // Half a set is the least there is, and a muscle left empty would say it had none.
  it.each(["male", "female"] as const)("has lines on every muscle at half a set, and never a speck, on the %s body", (sex) => {
    const seen = new Map(MUSCLES.map((m) => [m, 0]));
    for (const side of ["front", "back"] as const) {
      for (const [muscle] of BODIES[sex][side].shapes) {
        const lines = drawn(side, { [muscle]: 0.5 }, sex)[0]!.lines;
        seen.set(muscle, seen.get(muscle)! + lines.length);
        const all = [...lines, ...drawn(side, { [muscle]: 15 }, sex)[0]!.lines];
        expect([muscle, all.filter((l) => l.long < 2)]).toEqual([muscle, []]);
      }
    }
    expect([...seen].filter(([, n]) => n < 2)).toEqual([]);
  });

  it("draws the left as the mirror of the right", () => {
    for (const [side, muscle] of [["front", "quads"], ["front", "chest"], ["back", "lats"], ["back", "hamstrings"]] as const) {
      const lines = drawn(side, { [muscle]: 8 })[0]!.lines;
      const [left, right] = [lines.filter((l) => l.from[0] < 0), lines.filter((l) => l.from[0] > 0)];
      const at = ([x, y]: number[], [u, v]: number[]) => Math.hypot(x! + u!, y! - v!) < 3;
      const alike = left.filter((l) => right.some((r) => (at(l.from, r.from) && at(l.to, r.to)) || (at(l.from, r.to) && at(l.to, r.from))));
      expect([muscle, alike.length / left.length > 0.7, alike.length, left.length]).toEqual([muscle, true, alike.length, left.length]);
    }
  });

  // They are cut there one by one, in place of a clip.
  it.each(["front", "back"] as const)("ends every line at its muscle's edge, on the %s", (side) => {
    for (const [muscle] of BODIES.male[side].shapes) {
      const [stroke] = drawn(side, { [muscle]: 8 });
      expect([muscle, stroke?.lines.length ?? 0]).not.toEqual([muscle, 0]);
      const out = stroke!.lines.flatMap((l) => [l.from, l.to]).filter((p) => inside(side, muscle, p) < -0.6);
      expect([muscle, out]).toEqual([muscle, []]);
    }
  });
});
