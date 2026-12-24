import type { Muscle, Sex } from "@dashboard/shared";
import { cell, linked, sample, type Grid, type Piece } from "@/land/contour";
import { sheet } from "@/land/draw";
import { LAND_WEEKS, heightAt, type Land } from "@/land/field";
import { BODIES, depthIn, ringsOf, TALL, type Side } from "./body";

/** The grid a muscle's lines are found on, in px. */
const CELL = 2;
/** How far a muscle stands up from the land: 0 lies flat, 1 is half a ball. */
const BEND = 0.9;

/** The room between two lines for so many sets a week. From 15 up they are as close as lines can be and still be lines. */
const gapFor = (sets: number) => 9.5 - 6.4 * Math.min(1, Math.sqrt(sets / 15));

/** One shape, raised from the land that lies under it. */
interface Hill {
  /** In px, as far up as along, so its lines stand as far apart on any land. */
  ground: Grid;
  /** How far in from the shape's edge each point is, in px; below 0 outside it. */
  depth: Grid;
  left: number;
  top: number;
}

/** One muscle's hills. The body lies on the last five weeks of the land, each side of it on its own half of the week. */
function hillsOf(muscle: Muscle, sex: Sex, side: Side, land: Land, h: number): Hill[] {
  const k = h / TALL;
  const under = (x: number, y: number) =>
    heightAt(land, (x / k / 920 + 0.5) * 3.1 + (side === "back" ? 3.2 : -0.2), LAND_WEEKS - 0.5 - (y / h) * 5.2);

  return BODIES[sex][side].shapes.filter(([m]) => m === muscle).flatMap(([, path]) =>
    ringsOf(path).map((ring) => {
      const [xs, ys] = [ring.map((p) => p[0] * k), ring.map((p) => p[1] * k)];
      const [left, top] = [Math.min(...xs) - 1, Math.min(...ys) - 1];
      const nx = Math.ceil((Math.max(...xs) + 1 - left) / CELL);
      const ny = Math.ceil((Math.max(...ys) + 1 - top) / CELL);
      const ground = sample(nx, ny, (x, y) => under(left + x * CELL, top + y * CELL));
      const depth = sample(nx, ny, (x, y) => depthIn(ring, (left + x * CELL) / k, (top + y * CELL) / k) * k);

      const { g } = ground;
      const slopes: number[] = [];
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          const o = y * (nx + 1) + x;
          slopes.push(Math.hypot(g[o + 1]! - g[o]!, g[o + nx + 1]! - g[o]!) / CELL);
        }
      }
      const usual = Math.max(1e-6, slopes.sort((a, b) => a - b)[slopes.length >> 1]!);
      const most = depth.g.reduce((a, b) => Math.max(a, b), 0);
      depth.g.forEach((d, i) => {
        // Round at the top and steep at the edge, and on down outside it, so no line turns back before it is cut off.
        const t = Math.max(-0.35, d / most);
        g[i] = g[i]! / usual + BEND * most * (t < 0 ? 2 * t : Math.sqrt(1 - (1 - t) ** 2));
      });
      return { ground, depth, left, top };
    }),
  );
}

/** A grid's value at the end of a piece, which always lies on one of the grid's own lines. */
function valueAt({ g, nx }: Grid, x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const o = j * (nx + 1) + i;
  const next = x > i ? o + 1 : y > j ? o + nx + 1 : o;
  return g[o]! + (g[next]! - g[o]!) * (x - i + y - j);
}

/** A hill's lines, `gap` px of height apart, each ending at the shape's edge: a clip would cost more than all of them. */
function linesOn({ ground, depth, left, top }: Hill, gap: number): number[][][] {
  const pieces: Piece[] = [];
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
  return linked(pieces).map((line) => line.map(([x, y]) => [left + x * CELL, top + y * CELL]));
}

/**
 * Draws one side of the body, `h` px tall: black, with each muscle filled by the land's lines, closer the more sets it had.
 * Finding a muscle's hills is most of the work, so it waits until the muscle has a set, and is kept: new figures only need new lines.
 * The drawing is null where there is no canvas (jsdom).
 */
export function muscleDrawing(sex: Sex, side: Side, land: Land, h: number): (sets: Readonly<Record<Muscle, number>>) => HTMLCanvasElement | null {
  const view = BODIES[sex][side];
  const k = h / TALL;
  const muscles = [...new Set(view.shapes.map(([muscle]) => muscle))];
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
    ctx.beginPath();
    for (const muscle of muscles) {
      if (!sets[muscle]) continue;
      if (!hills.has(muscle)) hills.set(muscle, hillsOf(muscle, sex, side, land, h));
      for (const line of hills.get(muscle)!.flatMap((hill) => linesOn(hill, gapFor(sets[muscle]) * size))) {
        // Rounded: it bends at each point, and touches the middle of every piece.
        ctx.moveTo(line[0]![0]!, line[0]![1]!);
        for (let i = 1; i < line.length - 1; i++) {
          const [[x, y], [nx, ny]] = [line[i] as [number, number], line[i + 1] as [number, number]];
          ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
        }
        ctx.lineTo(line[line.length - 1]![0]!, line[line.length - 1]![1]!);
      }
    }
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.25 * size;
    ctx.stroke();
    return canvas;
  };
}
