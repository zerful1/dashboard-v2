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
/** A piece thinner than this is 2 px or less on a phone: two edges with no room for a line between them. */
const THIN = 13;

const NAMES = {
  TRAPEZIUS: "traps", CHEST: "chest", SHOULDERS_FRONT: "front-delts", SHOULDERS_SIDE: "side-delts", SHOULDERS_REAR: "rear-delts",
  BICEPS: "biceps", TRICEPS: "triceps", FOREARMS: "forearms", OBLIQUES: "obliques", CORE: "abs", ABDUCTORS: "abductors",
  ADDUCTORS: "adductors", QUADS: "quads", CALVES: "calves", RHOMBOIDS: "upper-back", LATS: "lats", BACK_LOWER: "lower-back",
  GLUTES: "glutes", HAMSTRINGS: "hamstrings",
};

/**
 * Where each pointer ends. These and FROM (pointers.ts) were found together, by trying thousands of places for the ones that
 * keep every line farthest from the other muscles' dots, with any of the muscles left out. tests/muscleBody.test.ts checks it.
 */
const POINT_AT = {
  "male-front": {
    chest: [-46, 437], "front-delts": [-215, 394], "side-delts": [-299, 477], biceps: [-285, 599], forearms: [-300, 750],
    obliques: [-132, 796], abs: [-34, 874], quads: [-148, 1117], adductors: [-33, 1125],
  },
  "male-back": {
    traps: [59, 320], "upper-back": [73, 520], "rear-delts": [249, 444], triceps: [268, 597], lats: [80, 637], "lower-back": [32, 813],
    glutes: [54, 1037], abductors: [185, 1074], hamstrings: [177, 1313], calves: [204, 1606],
  },
  "female-front": {
    chest: [-60, 423], "front-delts": [-174, 398], "side-delts": [-250, 470], biceps: [-227, 597], forearms: [-260, 749],
    obliques: [-115, 817], abs: [-31, 885], quads: [-136, 1085], adductors: [-39, 1116],
  },
  "female-back": {
    traps: [48, 381], "upper-back": [41, 505], "rear-delts": [201, 458], triceps: [213, 572], lats: [58, 679], "lower-back": [66, 826],
    glutes: [66, 1060], abductors: [190, 1062], hamstrings: [98, 1302], calves: [122, 1592],
  },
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

/** Rings cut in two muscles along a line, given as its height so far out from the middle, with room between them for both edges. */
const cut = (list, upper, lower, line) => {
  const below = ([x, y]) => y - line(Math.abs(x));
  const half = (side) => list.map((ring) => part(ring, side)).filter((ring) => ring.length > 2);
  return [[upper, half((p) => -4 - below(p))], [lower, half((p) => below(p) - 4)]];
};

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

/** The roomiest spot in a ring. */
function middle(ring) {
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  let best = { room: -1, at: [0, 0] };
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 4) {
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 4) {
      const room = depth(ring, [x, y]);
      if (room > best.room) best = { room, at: [x, y] };
    }
  }
  return best.at;
}

/** How thick a ring is where it is thickest, measured finely round its roomiest spot: the thinnest are only a few units wide. */
function thickness(ring) {
  const [x, y] = middle(ring);
  const near = [-3, -2, -1, 0, 1, 2, 3];
  return 2 * Math.max(...near.flatMap((a) => near.map((b) => depth(ring, [x + a, y + b]))));
}

const mean = (list, i) => list.flat().reduce((sum, p) => sum + p[i], 0) / list.flat().length;

/** One side's shapes without the slivers. A piece is as thick as the thinner of it and its twin across the body, so both go or neither. */
function sturdy(shapes) {
  const across = (ring, i) => (Math.min(...ring.map((p) => p[i])) + Math.max(...ring.map((p) => p[i]))) / 2;
  const all = shapes.flatMap(([name, list]) => list.map((ring) => ({ name, ring, x: across(ring, 0), y: across(ring, 1), thick: thickness(ring) })));
  const keep = new Set(
    all.flatMap((a) => {
      const off = (b) => Math.hypot(a.x + b.x, a.y - b.y);
      const twin = all.filter((b) => b.name === a.name && a.x * b.x < 0).sort((b, c) => off(b) - off(c))[0];
      return twin && off(twin) < 40 && Math.min(a.thick, twin.thick) >= THIN ? [a.ring] : [];
    }),
  );
  // The triceps seen from the front are nothing but slivers.
  const drawn = new Set(all.filter((a) => keep.has(a.ring)).map((a) => a.name));
  return shapes.map(([name, list]) => [name, drawn.has(name) ? list.filter((ring) => keep.has(ring)) : list]).filter(([, list]) => list.length);
}

/**
 * The female's hair is up from behind, and from the front there is none, so the front takes the back's outline above the
 * ears, turned round. Both outlines start at the top of the head; the heights are where the hair meets the ears.
 */
function withHair(front, back) {
  const [low, top] = [(ring, y) => ring.findIndex((p) => p[1] >= y), (ring, y) => ring.findLastIndex((p) => p[1] >= y)];
  const body = front.slice(low(front, 144), top(front, 144) + 1);
  const hair = [...back.slice(top(back, 164)), ...back.slice(0, low(back, 164) + 1)].reverse();
  const [[left, y], [right]] = [body[0], body.at(-1)];
  const [[from, high], [to]] = [hair[0], hair.at(-1)];
  return [...body, ...hair.slice(1, -1).map(([a, b]) => [right + ((a - from) / (to - from)) * (left - right), (b * y) / high].map(Math.round))];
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
  let behind;
  for (const side of ["back", "front"]) {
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

    const edge = fitted(outline);
    if (side === "back") behind = edge;
    else if (sex === "female") edge[0] = withHair(edge[0], behind[0]);

    // Drawn, but no muscle of the map's.
    const plain = [];
    const all = drawing.muscles.flatMap((m) => {
      const list = fitted(rings(m.d));
      let name = NAMES[m.group];
      // From the front the largest piece of a lower leg is the shin, which the source counts as calf.
      if (name === "calves" && side === "front") plain.push(...list.sort((a, b) => areaOf(b) - areaOf(a)).splice(0, 1));
      // One piece from the neck to the middle of the back on this view, cut where the male's top part ends.
      if (view === "female-back" && name === "traps" && mean(list, 1) > 420) return cut(list, "traps", "upper-back", (x) => 476 - 0.76 * x);
      // A shrug works the top of the trapezius. The rest, down the middle of the back, is what a row works.
      if (name === "traps" && mean(list, 1) > 420) name = "upper-back";
      // The source has these two the wrong way round on this one view.
      if (view === "female-front" && (name === "adductors" || name === "abductors")) name = Math.abs(mean(list, 0)) > 90 ? "abductors" : "adductors";
      // The hip's muscle ends a third of the way down the thigh. The source takes it on to the knee, over the outer quad.
      if (name === "abductors") return cut(list, "abductors", "quads", (x) => 1120 + 0.9 * (x - 200));
      // Beside the traps, this view has the thin muscles of the neck.
      if (view === "female-front" && name === "traps") return [[name, list.filter((ring) => Math.abs(mean([ring], 0)) > 80)]];
      return [[name, list]];
    });
    // One path for each muscle, left and right together, so a pointer over any part of it lights it all.
    const shapes = new Map();
    for (const [name, list] of sturdy(all)) shapes.set(name, [...(shapes.get(name) ?? []), ...list]);

    bodies[sex][side] = { width: Math.round((right - left) * k), outline: written(edge), plain: written(plain), shapes: [...shapes].map(([n, list]) => [n, written(list)]), at: POINT_AT[view] };
    console.log(view, "width", bodies[sex][side].width, "muscles", shapes.size);
  }
}
writeFileSync(to, `${JSON.stringify(bodies)}\n`);
console.log("wrote", to);
