import { unit } from "./camera";
import { ACROSS, ALONG, groundAt, mix, type Ground } from "./ground";

/** Points a day each way: fewer, and a lip near the camera shows its straight pieces. */
const FINE = 8;
/** The week the points begin at. In the air a year begins and ends along a slanted line, a day further back for each weekday, so its first Sundays lie before its first row. */
const START = -1.5;
/** A low sun from the left, a little in front. */
const SUN = unit([-0.8, 0.4, 0.2]);

/** What is known at a point of the grid. A corner is the same, and then which sheet it is on and how far down a cut face: 0 at the lip, 1 at the foot, -1 on a flat top. */
const KNOWN = 9;
/** Places where a sheet starts between two points: a usual year has 20,000, and 25 kilos lost in one 60,000. */
const MOST_CUTS = 2e5;
/** How a corner's numbers go to the chip: weekday, week, height, kilos; uphill across and along, sheets up, sunlight; time off, which sheet, down the face. */
export const CORNER: readonly number[] = [4, 4, 3];
const SIZE = KNOWN + 2;
const [HEIGHT, KILOS, UP] = [2, 3, 6];

export interface Stack {
  corners: Float32Array;
  /** Three corners to a triangle. */
  order: Uint32Array;
}

/** The land at every point of a grid over the year, each with what `KNOWN` counts. Its height leaves out the sheets, which are added as they are cut. */
function gridOf(g: Ground, nx: number, ny: number): Float32Array {
  /** A number for each day, read at every point, and at some points further out on both sides. */
  const read = (days: readonly number[], aside: number) => {
    const out = new Float32Array((nx + 2 * aside + 1) * (ny + 1));
    for (let j = 0, p = 0; j <= ny; j++) for (let i = -aside; i <= nx + aside; i++) out[p++] = groundAt(days, i / FINE - 0.5, j / FINE + START);
    return out;
  };
  // Hills a week out throw their shadows in here.
  const out = 7 * FINE;
  const [y, sheets, kilos, off] = [read(g.heights, out), read(g.sheets, 1), read(g.kilos, 0), read(g.off.map(Number), 0)];
  const [wide, row] = [nx + 2 * out + 1, nx + 3];
  const highest = y.reduce((a, b) => Math.max(a, b));
  const [dx, dz] = [ACROSS / FINE, ALONG / FINE];
  const flat = Math.hypot(SUN[0], SUN[2]);
  const [di, dj, rise] = [SUN[0] / flat / dx, -SUN[2] / flat / dz, SUN[1] / flat];

  const grid = new Float32Array((nx + 1) * (ny + 1) * KNOWN);
  let o = 0;
  for (let j = 0; j <= ny; j++) {
    const [before, after] = [Math.max(0, j - 1), Math.min(ny, j + 1)];
    const long = (after - before) * dz;
    for (let i = 0; i <= nx; i++) {
      const x = i + out;
      const here = y[j * wide + x]!;
      const across = (y[j * wide + x + 1]! - y[j * wide + x - 1]!) / (2 * dx);
      const along = (y[after * wide + x]! - y[before * wide + x]!) / long;
      // Nothing made in here but numbers: it runs half a million times before the first picture.
      let shade = 0;
      for (let k = 1; k <= 26 && shade < 1; k++) {
        const far = k * 0.24;
        const a = x + di * far;
        const b = j + dj * far;
        if (b < 0 || b >= ny || here + far * rise > highest) break;
        const [m, n] = [Math.floor(a), Math.floor(b)];
        const c = n * wide + m;
        const top = mix(mix(y[c]!, y[c + 1]!, a - m), mix(y[c + wide]!, y[c + wide + 1]!, a - m), b - n);
        shade = Math.max(shade, (top - here - far * rise) / (0.12 + far * 0.09));
      }
      const lit = Math.max(0, SUN[1] - across * SUN[0] + along * SUN[2]) / Math.hypot(across, 1, along);
      const up = sheets[j * row + i + 1]!;
      grid[o++] = i / FINE - 0.5;
      grid[o++] = j / FINE + START;
      grid[o++] = here - g.thick * up;
      grid[o++] = kilos[j * (nx + 1) + i]!;
      grid[o++] = (sheets[j * row + i + 2]! - sheets[j * row + i]!) / (2 * dx);
      grid[o++] = (sheets[before * row + i + 1]! - sheets[after * row + i + 1]!) / long;
      grid[o++] = up;
      grid[o++] = lit ** 1.25 * (1 - Math.min(1, shade));
      grid[o++] = off[j * (nx + 1) + i]!;
    }
  }
  return grid;
}

/** The year as a stack of card: a sheet to every fine line of the map, flat on top, and a cut face from each lip down to the sheet below. One week wide: on either side stands the same land a week along. */
export function stackOf(g: Ground): Stack {
  // Half a day past today, and a hair more for the edge drawn there. On the side of the Mondays that is in next week's row.
  const end = g.last + 0.65;
  const [nx, ny] = [7 * FINE, Math.ceil((Math.max(g.weeks - 0.5, (end + 0.5) / 7) - START) * FINE)];
  const [row, points] = [nx + 1, (nx + 1) * (ny + 1)];
  const grid = gridOf(g, nx, ny);
  const up = (p: number) => grid[p * KNOWN + UP]!;
  const on = Int32Array.from({ length: points }, (_, p) => Math.floor(up(p)));

  // Room for all there can be: each sheet that starts between two points adds four corners, and up to four triangles.
  let cuts = 0;
  for (let p = 0; p < points; p++) for (const q of [p + 1, p + row - 1, p + row]) if (q < points) cuts += Math.abs(on[q]! - on[p]!);
  // Two people's weights under one name could take more memory than a phone has: a sheet to every other line, then.
  if (cuts > MOST_CUTS) return stackOf({ ...g, sheets: g.sheets.map((s) => s / 2), thick: g.thick * 2, step: g.step * 2 });
  const corners = new Float32Array(SIZE * (points + 4 * cuts));
  const order = new Uint32Array(6 * nx * ny + 12 * cuts);
  let [made, used] = [0, 0];
  const triangle = (a: number, b: number, c: number) => {
    order[used++] = a;
    order[used++] = b;
    order[used++] = c;
  };
  /** A corner `t` of the way from one point to another. */
  const corner = (p: number, q: number, t: number, sheet: number, down: number) => {
    const o = made * SIZE;
    for (let i = 0; i < KNOWN; i++) corners[o + i] = mix(grid[p * KNOWN + i]!, grid[q * KNOWN + i]!, t);
    corners[o + HEIGHT]! += g.thick * (sheet + 0.5 - Math.max(0, down));
    // The map's own line, still there on the way down, stays at the lip instead of running down the face.
    if (down > 0) corners[o + KILOS]! -= g.step / 2;
    corners[o + KNOWN] = sheet;
    corners[o + KNOWN + 1] = down;
    return made++;
  };

  // Every corner is made once, by the first triangle that asks for it.
  const tops = new Int32Array(points).fill(-1);
  const top = (p: number) => (tops[p]! < 0 ? (tops[p] = corner(p, p, 0, on[p]!, -1)) : tops[p]!);
  /** Of the four where a sheet starts: on it, on the one below, and the lip and the foot of the face between them. */
  const [UNDER, LIP, FOOT] = [1, 2, 3];
  const starts = new Int32Array(points * 3).fill(-1);
  const start = (p: number, q: number, sheet: number): number => {
    if (p > q) return start(q, p, sheet);
    const edge = p * 3 + (q - p === 1 ? 0 : q - p === row ? 1 : 2);
    const first = Math.min(on[p]!, on[q]!) + 1;
    if (starts[edge]! < 0) {
      starts[edge] = made;
      for (let k = first; k <= Math.max(on[p]!, on[q]!); k++) {
        const t = (k - up(p)) / (up(q) - up(p));
        corner(p, q, t, k, -1);
        corner(p, q, t, k - 1, -1);
        corner(p, q, t, k, 0);
        corner(p, q, t, k, 1);
      }
    }
    return starts[edge]! + (sheet - first) * 4;
  };

  /** Shares a triangle of the grid out between the sheets it spans, from its lowest point up. */
  const split = (a: number, b: number, c: number) => {
    if (up(a) > up(b)) [a, b] = [b, a];
    if (up(b) > up(c)) [b, c] = [c, b];
    if (up(a) > up(b)) [a, b] = [b, a];
    let first = top(a);
    let before = -1;
    const round = (corner: number) => {
      if (before >= 0) triangle(first, before, corner);
      before = corner;
    };
    for (let k = on[a]!; ; k++) {
      if (on[b] === k) round(top(b));
      if (on[c] === k) return round(top(c));
      // Where the next sheet starts: always between the lowest point and the highest, and on one side or the other of the middle one.
      const near = on[b]! > k ? start(a, b, k + 1) : start(b, c, k + 1);
      const far = start(a, c, k + 1);
      round(near + UNDER);
      round(far + UNDER);
      triangle(near + LIP, far + LIP, near + FOOT);
      triangle(near + FOOT, far + LIP, far + FOOT);
      [first, before] = [far, near];
    }
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      // Only where there is a day of the year: by the map's whole days, or by the line at the square's near corner and its far one.
      const [u, v] = [i / FINE - 0.5, j / FINE + START];
      const [whole, line] = [Math.floor(v + 0.5) * 7 + Math.floor(u + 0.5), v * 7 + u];
      if (Math.min(whole, line) > end || Math.max(whole, line + 8 / FINE) < g.first - 0.5) continue;
      const p = j * row + i;
      split(p, p + 1, p + row);
      split(p + row, p + 1, p + row + 1);
    }
  }
  return { corners: corners.subarray(0, made * SIZE), order: order.subarray(0, used) };
}
