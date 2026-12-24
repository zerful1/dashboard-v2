import type { Muscle, Sex } from "@dashboard/shared";
import { cell, linked, sample, type Grid, type Piece } from "@/land/contour";
import { sheet } from "@/land/draw";
import { LAND_WEEKS, heightAt, type Land } from "@/land/field";
import { BODIES, depthIn, ringsOf, TALL, type Side } from "./body";

/** The grid a muscle's lines are found on, in px. */
const CELL = 2;
/** How far a muscle stands up from the land: 0 lies flat, 1 is as tall as half its width. */
const BEND = 0.8;
/** How steep its sides get. A ball's own edge is upright, and the lines there would run together into one white band. */
const STEEP = 1.9;
/** Where they get that steep, from the edge (0) to the middle (1), and the height there. */
const RIM = 1 - STEEP / Math.hypot(1, STEEP);
const HIGH = 1 / Math.hypot(1, STEEP);
/** How steeply the land is tipped towards the feet, beside its own steepest part. Over 1, or a muscle can have a flat patch with no lines. */
const TIP = 1.4;
/** A line shorter than this, in px, is only a speck. */
const SPECK = 2;
/** The sets a week that fill a muscle: from there up the lines are as close as they can be and still be lines. */
export const FULL = 15;

/** The room between two lines, how wide they are and how white, for so many sets a week. By spacing alone 9 sets looked like 15. */
export function look(sets: number): { gap: number; wide: number; white: number } {
  // The greyest must be brighter than the muscle's own edge.
  const less = 1 - Math.min(1, sets / FULL);
  return { gap: 3.2 + 8 * less ** 2, wide: 1.6 - 0.5 * less, white: Math.round(255 * (1 - 0.6 * less ** 1.5)) };
}

/** One shape, raised from the land that lies under it. */
interface Hill {
  /** In px, as far up as along, so its lines stand as far apart on any land. Its top is at 0. */
  ground: Grid;
  /** How far in from the shape's edge each point is, in px; below 0 outside it. */
  depth: Grid;
  left: number;
  top: number;
}

/**
 * One muscle's hills. The body lies on the last five weeks of the land, each side of it on its own half of the week.
 * The land is tipped, so lines run across a muscle as they do on an engraving, and mirrored, so the left matches the right.
 */
function hillsOf(path: string, side: Side, land: Land, h: number): Hill[] {
  const k = h / TALL;
  const under = (x: number, y: number) =>
    heightAt(land, (x / k / 920 + 0.5) * 3.1 + (side === "back" ? 3.2 : -0.2), LAND_WEEKS - 0.5 - (y / h) * 5.2);

  return ringsOf(path).flatMap((ring) => {
    const [xs, ys] = [ring.map((p) => p[0] * k), ring.map((p) => p[1] * k)];
    const [left, top] = [Math.min(...xs) - 1, Math.min(...ys) - 1];
    const right = Math.max(...xs) + 1;
    const nx = Math.ceil((right - left) / CELL);
    const ny = Math.ceil((Math.max(...ys) + 1 - top) / CELL);
    const mirror = left + right > 0 ? -1 : 1;
    const ground = sample(nx, ny, (x, y) => under(mirror * (left + x * CELL), top + y * CELL));
    const depth = sample(nx, ny, (x, y) => depthIn(ring, (left + x * CELL) / k, (top + y * CELL) / k) * k);

    const { g } = ground;
    /** How steep the ground is where only so much of it is steeper. */
    const steep = (less: number) => {
      const slopes: number[] = [];
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          const o = y * (nx + 1) + x;
          slopes.push(Math.hypot(g[o + 1]! - g[o]!, g[o + nx + 1]! - g[o]!) / CELL);
        }
      }
      return Math.max(1e-6, slopes.sort((a, b) => a - b)[Math.floor(slopes.length * (1 - less))]!);
    };
    const steepest = steep(0.05);
    g.forEach((v, i) => (g[i] = v / steepest - TIP * CELL * Math.floor(i / (nx + 1))));
    // A little steeper than the middle one, or the lines on a steep part would run together.
    const usual = steep(0.35);
    const most = depth.g.reduce((a, b) => Math.max(a, b), 0);
    depth.g.forEach((d, i) => {
      // Round like a ball, and on down outside the edge, so no line turns back before it is cut off.
      const t = Math.max(-0.35, d / most);
      g[i] = g[i]! / usual + BEND * most * (t < RIM ? HIGH + STEEP * (t - RIM) : Math.sqrt(1 - (1 - t) ** 2));
    });
    const inside = g.filter((_, i) => depth.g[i]! >= 0);
    // A sliver can lie between the grid's points.
    if (!inside.length) return [];
    const peak = Math.max(...inside);
    ground.g = g.map((v) => v - peak);
    return { ground, depth, left, top };
  });
}

/** A grid's value at the end of a piece, which always lies on one of the grid's own lines. */
function valueAt({ g, nx }: Grid, x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const o = j * (nx + 1) + i;
  const next = x > i ? o + 1 : y > j ? o + nx + 1 : o;
  return g[o]! + (g[next]! - g[o]!) * (x - i + y - j);
}

/** A hill's lines, `gap` px of height apart, each ending at the shape's edge: a clip would cost more than all of them. */
function linesOn({ ground: { g, nx, ny }, depth, left, top }: Hill, gap: number): number[][][] {
  const pieces: Piece[] = [];
  // The first is half a gap down: at the very top it would be a dot.
  const ground = { g: g.map((v) => v + gap / 2), nx, ny };
  for (let y = 0; y < ground.ny; y++) {
    for (let x = 0; x < ground.nx; x++) {
      cell(ground, x, y, gap, (_line, a, b, c, d) => {
        const [from, to] = [valueAt(depth, a, b), valueAt(depth, c, d)];
        if (from < 0 && to < 0) return;
        const t = from / (from - to);
        const edge = [a + (c - a) * t, b + (d - b) * t] as const;
        pieces.push(from < 0 ? [...edge, c, d] : to < 0 ? [a, b, ...edge] : [a, b, c, d]);
      });
    }
  }
  return linked(pieces)
    .map((line) => line.map(([x, y]) => [left + x * CELL, top + y * CELL]))
    .filter((line) => line.reduce((sum, [x, y], i) => (i ? sum + Math.hypot(x! - line[i - 1]![0]!, y! - line[i - 1]![1]!) : 0), 0) >= SPECK);
}

/**
 * Draws one side of the body, `h` px tall: black, with each muscle filled by the land's lines, closer, wider and whiter the more sets it had.
 * Finding a muscle's hills is most of the work, so it waits until the muscle has a set, and is kept: new figures only need new lines.
 * The drawing is null where there is no canvas (jsdom).
 */
export function muscleDrawing(sex: Sex, side: Side, land: Land, h: number): (sets: Readonly<Record<Muscle, number>>) => HTMLCanvasElement | null {
  const view = BODIES[sex][side];
  const k = h / TALL;
  const hills = new Map<Muscle, Hill[]>();
  return (sets) => {
    const made = sheet(view.width * k, h, Math.min(window.devicePixelRatio || 1, 3));
    if (!made) return null;
    const [canvas, ctx] = made;
    ctx.translate((view.width * k) / 2, 0);

    const body = new Path2D();
    body.addPath(new Path2D(view.outline), new DOMMatrix([k, 0, 0, k, 0, 0]));
    ctx.fillStyle = "#000000";
    ctx.fill(body);

    const size = Math.max(0.8, Math.min(1.2, h / 420));
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    for (const [muscle, path] of view.shapes) {
      if (!sets[muscle]) continue;
      if (!hills.has(muscle)) hills.set(muscle, hillsOf(path, side, land, h));
      const { gap, wide, white } = look(sets[muscle]);
      ctx.strokeStyle = `rgb(${white} ${white} ${white})`;
      ctx.lineWidth = wide * size;
      ctx.beginPath();
      for (const line of hills.get(muscle)!.flatMap((hill) => linesOn(hill, gap * size))) {
        // Rounded: it bends at each point, and touches the middle of every piece.
        ctx.moveTo(line[0]![0]!, line[0]![1]!);
        for (let i = 1; i < line.length - 1; i++) {
          const [[x, y], [nx, ny]] = [line[i] as [number, number], line[i + 1] as [number, number]];
          ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
        }
        ctx.lineTo(line[line.length - 1]![0]!, line[line.length - 1]![1]!);
      }
      ctx.stroke();
    }
    return canvas;
  };
}
