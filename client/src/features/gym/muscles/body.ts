import type { Muscle, Sex } from "@dashboard/shared";
import type { Point } from "@/land/contour";
import bodies from "./bodies.json";

export type Side = "front" | "back";

/** One side of a body, in units of its own: TALL from head to foot, and centred on x = 0. */
export interface BodyView {
  width: number;
  outline: string;
  /** What is drawn on it that is none of the muscles, such as the shins; empty where there is nothing. */
  plain: string;
  /** Each muscle seen from here and all its shapes, left and right, in one path. */
  shapes: [Muscle, string][];
  /** Where a pointer to each muscle ends. */
  at: Partial<Record<Muscle, Point>>;
}

export const TALL = 2000;
/** Drawn by client/scripts/muscle-bodies.mjs. */
export const BODIES = bodies as unknown as Record<Sex, Record<Side, BodyView>>;

/** A path's rings. The file writes each as one point and the steps from it. */
export function ringsOf(path: string): Point[][] {
  return path
    .split("z")
    .filter(Boolean)
    .map((ring) => {
      const n = ring.match(/-?\d+/g)!.map(Number);
      let [x, y] = [n[0]!, n[1]!];
      const out: Point[] = [[x, y]];
      for (let i = 2; i + 1 < n.length; i += 2) out.push([(x += n[i]!), (y += n[i + 1]!)]);
      return out;
    });
}

/** How far a point lies in from a ring's nearest edge; below 0, how far outside it. */
export function depthIn(ring: readonly Point[], x: number, y: number): number {
  let inside = false;
  let least = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j]!;
    const [bx, by] = ring[i]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const dx = bx - ax;
    const dy = by - ay;
    const long = dx * dx + dy * dy;
    const t = long ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long)) : 0;
    least = Math.min(least, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
  }
  return inside ? Math.sqrt(least) : -Math.sqrt(least);
}

/** Where the two sides stand in a box `w` wide: the middle of each. */
export function standing(sex: Sex, w: number, h: number, between: number): Record<Side, number> {
  const [front, back] = [BODIES[sex].front.width * (h / TALL), BODIES[sex].back.width * (h / TALL)];
  const left = (w - front - between - back) / 2;
  return { front: left + front / 2, back: left + front + between + back / 2 };
}

/** The muscle under a point, or the nearest within `reach` of it: some are thinner than a fingertip. Any of `among`. */
export function muscleAt(view: BodyView, x: number, y: number, reach: number, among?: readonly Muscle[]): Muscle | null {
  let best: Muscle | null = null;
  let most = -reach;
  for (const [muscle, path] of view.shapes) {
    if (among && !among.includes(muscle)) continue;
    for (const ring of ringsOf(path)) {
      const depth = depthIn(ring, x, y);
      if (depth >= 0) return muscle;
      if (depth > most) [best, most] = [muscle, depth];
    }
  }
  return best;
}
