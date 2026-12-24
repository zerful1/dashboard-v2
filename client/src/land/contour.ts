/** Heights on a square grid of (nx + 1) by (ny + 1) points. */
export interface Grid {
  g: Float32Array;
  nx: number;
  ny: number;
}

export function sample(nx: number, ny: number, height: (x: number, y: number) => number): Grid {
  const g = new Float32Array((nx + 1) * (ny + 1));
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) g[y * (nx + 1) + x] = height(x, y);
  return { g, nx, ny };
}

/** Every contour crossing one cell, as `emit(line, x1, y1, x2, y2)` in grid units; line n stands at n × interval. */
export function cell(
  { g, nx }: Grid,
  x: number,
  y: number,
  interval: number,
  emit: (line: number, x1: number, y1: number, x2: number, y2: number) => void,
): void {
  const o = y * (nx + 1) + x;
  const a = g[o]!;
  const b = g[o + 1]!;
  const c = g[o + nx + 2]!;
  const d = g[o + nx + 1]!;
  const hi = Math.max(a, b, c, d);
  for (let l = Math.ceil(Math.min(a, b, c, d) / interval); l * interval < hi; l++) {
    const L = l * interval;
    const p: number[] = [];
    if (a < L !== b < L) p.push(x + (L - a) / (b - a), y);
    if (b < L !== c < L) p.push(x + 1, y + (L - b) / (c - b));
    if (d < L !== c < L) p.push(x + (L - d) / (c - d), y + 1);
    if (a < L !== d < L) p.push(x, y + (L - a) / (d - a));
    for (let q = 0; q + 3 < p.length; q += 4) emit(l, p[q]!, p[q + 1]!, p[q + 2]!, p[q + 3]!);
  }
}

/** A piece of a line, end to end: x1, y1, x2, y2. */
export type Piece = readonly [number, number, number, number];
export type Point = [x: number, y: number];

/** Pieces that meet end to end, joined into whole lines: a curve can only be drawn through a line in one piece. */
export function linked(pieces: readonly Piece[]): Point[][] {
  // Two cells work out a point on the edge between them alike, so ends that meet are equal.
  const key = (x: number, y: number) => y * 8192 + x;
  const ends = new Map<number, number[]>();
  pieces.forEach(([a, b, c, d], i) => {
    for (const k of [key(a, b), key(c, d)]) {
      const here = ends.get(k);
      if (here) here.push(i);
      else ends.set(k, [i]);
    }
  });
  const used = new Set<number>();
  /** Every point after this one, to where the line ends or closes. */
  const follow = (x: number, y: number): Point[] => {
    const run: Point[] = [];
    for (;;) {
      const i = ends.get(key(x, y))!.find((j) => !used.has(j));
      if (i === undefined) return run;
      used.add(i);
      const [a, b, c, d] = pieces[i]!;
      [x, y] = a === x && b === y ? [c, d] : [a, b];
      run.push([x, y]);
    }
  };
  return pieces.flatMap(([a, b, c, d], i) => {
    if (used.has(i)) return [];
    used.add(i);
    const on = follow(c, d);
    return [[...follow(a, b).reverse(), [a, b], [c, d], ...on]];
  });
}
