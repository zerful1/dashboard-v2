import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Makes src/features/gym/muscles/bodies.json from the drawings in the npm package @musclemap/assets 1.1.0 (MIT; its notice is
 * in public/licences.txt). Unpack the package (`npm pack @musclemap/assets`), then:
 *   node client/scripts/muscle-bodies.mjs <the unpacked folder>
 * The curves become short straight pieces in whole numbers: a tenth of the size, and the map can measure from them.
 */

const from = resolve(process.argv[2]);
const to = resolve(dirname(fileURLToPath(import.meta.url)), "../src/features/gym/muscles/bodies.json");

/** Every view is this tall, and centred on x = 0. */
const TALL = 2000;
/** How far a straight piece may lie from the curve it stands for. */
const LOOSE = 1.1;

const NAMES = {
  TRAPEZIUS: "traps", CHEST: "chest", SHOULDERS_FRONT: "front-delts", SHOULDERS_SIDE: "side-delts", SHOULDERS_REAR: "rear-delts",
  BICEPS: "biceps", TRICEPS: "triceps", FOREARMS: "forearms", OBLIQUES: "obliques", CORE: "abs", ABDUCTORS: "abductors",
  ADDUCTORS: "adductors", QUADS: "quads", CALVES: "calves", RHOMBOIDS: "upper-back", LATS: "lats", BACK_LOWER: "lower-back",
  GLUTES: "glutes", HAMSTRINGS: "hamstrings",
};

/** Where a pointer reads best, for a muscle whose roomiest piece isn't it. */
const POINT_NEAR = {
  "male-front": { abs: [-41, 756] },
  "male-back": { "upper-back": [74, 519], triceps: [311, 584], calves: [197, 1599] },
  "female-front": { abs: [-38, 741] },
  "female-back": { calves: [190, 1570] },
};

/** Where the roomiest spot won't do: at a phone's size it would touch the next muscle's dot, or that muscle's line would run through it. */
const POINT_AT = {
  "male-front": { chest: [-76, 440], "front-delts": [-199, 384], "side-delts": [-300, 474], forearms: [-360, 730], obliques: [-134, 785] },
  "female-front": { chest: [-66, 440], "front-delts": [-176, 396], "side-delts": [-251, 470], forearms: [-298, 728], obliques: [-116, 782] },
  "female-back": { "upper-back": [40, 505] },
};

/** An M, L, C, Z path as rings of points. */
function rings(d) {
  const out = [];
  let ring = null;
  let x = 0;
  let y = 0;
  const line = (n) => {
    for (let i = 0; i < n.length; i += 2) ring.push(([x, y] = [n[i], n[i + 1]]));
  };
  for (const [, command, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const n = (rest.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (command === "M") {
      out.push((ring = []));
      line(n);
    }
    if (command === "L") line(n);
    if (command !== "C") continue;
    for (let i = 0; i < n.length; i += 6) {
      const [a, b, c, e, f, g] = n.slice(i, i + 6);
      const steps = Math.max(2, Math.ceil(Math.hypot(f - x, g - y) / 3));
      for (let s = 1; s <= steps; s++) {
        const u = s / steps;
        const v = 1 - u;
        ring.push([v ** 3 * x + 3 * v * v * u * a + 3 * v * u * u * c + u ** 3 * f, v ** 3 * y + 3 * v * v * u * b + 3 * v * u * u * e + u ** 3 * g]);
      }
      [x, y] = [f, g];
    }
  }
  return out.filter((r) => r.length > 2);
}

/** How far a point lies from the piece of line between two others. */
function away([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/** Leaves out every point the line can do without (Ramer, Douglas and Peucker's way). */
function thinned(ring) {
  const keep = new Set([0, ring.length - 1]);
  const parts = [[0, ring.length - 1]];
  while (parts.length) {
    const [a, b] = parts.pop();
    let most = LOOSE;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = away(ring[i], ring[a], ring[b]);
      if (d > most) [most, at] = [d, i];
    }
    if (at < 0) continue;
    keep.add(at);
    parts.push([a, at], [at, b]);
  }
  return ring.filter((_, i) => keep.has(i));
}

/** The part of a ring where `side` is above 0: the ring cut along a straight line. */
const part = (ring, side) =>
  ring.flatMap((b, i) => {
    const a = ring[(i || ring.length) - 1];
    const [from, to] = [side(a), side(b)];
    const t = from / (from - to);
    const cut = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t].map(Math.round);
    return [...(from > 0 !== to > 0 ? [cut] : []), ...(to > 0 ? [b] : [])];
  });

const areaOf = (ring) => Math.abs(ring.reduce((sum, p, i) => sum + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0) / 2);

/** How far in from the nearest edge, below 0 outside. */
function depth(ring, p) {
  let inside = false;
  let least = Infinity;
  ring.forEach((b, i) => {
    const a = ring[(i || ring.length) - 1];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    least = Math.min(least, away(p, a, b));
  });
  return inside ? least : -least;
}

/** The roomiest spot in a ring, and how much room it has. */
function middle(ring) {
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  let best = { room: -1, at: [0, 0] };
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 4) {
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 4) {
      const room = depth(ring, [x, y]);
      if (room > best.room) best = { room, at: [x, y] };
    }
  }
  return best;
}

/** Each ring as one absolute point and the steps from it. */
const written = (list) =>
  list
    .map(([start, ...rest]) => {
      let [x, y] = start;
      const steps = rest.map(([a, b]) => {
        const step = `${a - x} ${b - y}`;
        [x, y] = [a, b];
        return step;
      });
      return `M${start.join(" ")}l${steps.join(" ").replaceAll(" -", "-")}z`;
    })
    .join("");

const bodies = {};
for (const sex of ["male", "female"]) {
  bodies[sex] = {};
  for (const side of ["front", "back"]) {
    const view = `${sex}-${side}`;
    const drawing = (await import(pathToFileURL(resolve(from, `dist/${view}.js`)).href))[view.replace("-", "_").toUpperCase()];
    const outline = rings(drawing.outline[0].d);
    const [xs, ys] = [outline.flat().map((p) => p[0]), outline.flat().map((p) => p[1])];
    const [left, right, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys)];
    const k = TALL / (Math.max(...ys) - top);
    const fitted = (list) =>
      list
        .map((ring) => thinned(ring.map(([x, y]) => [(x - (left + right) / 2) * k, (y - top) * k])).map((p) => p.map(Math.round)))
        .map((ring) => ring.filter((p, i) => i === 0 || p[0] !== ring[i - 1][0] || p[1] !== ring[i - 1][1]))
        .filter((ring) => ring.length > 2 && areaOf(ring) > 30);

    // Drawn, but no muscle of the map's.
    const plain = [];
    const shapes = drawing.muscles.flatMap((m) => {
      const list = fitted(rings(m.d));
      const mean = (i) => list.flat().reduce((sum, p) => sum + p[i], 0) / list.flat().length;
      let name = NAMES[m.group];
      // From the front the largest piece of a lower leg is the shin, which the source counts as calf.
      if (name === "calves" && side === "front") plain.push(...list.sort((a, b) => areaOf(b) - areaOf(a)).splice(0, 1));
      // One piece from the neck to the middle of the back on this view, cut where the male's top part ends.
      if (view === "female-back" && name === "traps" && mean(1) > 420) {
        const below = ([x, y]) => y - (476 - 0.76 * Math.abs(x));
        return [["traps", list.map((r) => part(r, (p) => -4 - below(p)))], ["upper-back", list.map((r) => part(r, (p) => below(p) - 4))]];
      }
      // A shrug works the top of the trapezius. The rest, down the middle of the back, is what a row works.
      if (name === "traps" && mean(1) > 420) name = "upper-back";
      // The source has these two the wrong way round on this one view.
      if (view === "female-front" && (name === "adductors" || name === "abductors")) name = Math.abs(mean(0)) > 90 ? "abductors" : "adductors";
      return [[name, list]];
    });

    // Pointers come in from the outside: the left of the front view and the right of the back.
    const outer = side === "front" ? -1 : 1;
    const at = {};
    for (const name of new Set(shapes.map(([n]) => n))) {
      const [exact, near] = [POINT_AT[view]?.[name], POINT_NEAR[view]?.[name]];
      if (exact) {
        at[name] = exact;
        continue;
      }
      const spots = shapes
        .filter(([n]) => n === name)
        .flatMap(([, list]) => list)
        .map(middle)
        .filter((s) => s.at[0] * outer > 0);
      at[name] = spots.reduce((a, b) => {
        const better = near ? Math.hypot(b.at[0] - near[0], b.at[1] - near[1]) < Math.hypot(a.at[0] - near[0], a.at[1] - near[1]) : b.room > a.room;
        return better ? b : a;
      }).at;
    }
    bodies[sex][side] = { width: Math.round((right - left) * k), outline: written(fitted(outline)), plain: written(plain), shapes: shapes.map(([n, list]) => [n, written(list)]), at };
    console.log(view, "width", bodies[sex][side].width, "shapes", shapes.length, JSON.stringify(at));
  }
}
writeFileSync(to, `${JSON.stringify(bodies)}\n`);
console.log("wrote", to);
