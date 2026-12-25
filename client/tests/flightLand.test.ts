import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { shiftISO } from "@dashboard/shared";
import { canFly, yearMap } from "../src/features/year/yearMap";
import { ACROSS, ALONG, averages, groundAt, groundFrom, weekOf } from "../src/features/year/flight/ground";
import { landAt, project, skyline, towards, viewFrom, xOf, zOf, type Lie } from "../src/features/year/flight/camera";
import { sharpness } from "../src/features/year/flight/scene";
import { shaders } from "../src/features/year/flight/shaders";
import { CORNER, stackOf } from "../src/features/year/flight/stack";

const TODAY = "2026-12-24";
/** A year of weigh-ins that wanders, newest first. */
const year = Array.from({ length: 368 }, (_, i) => ({ date: shiftISO(TODAY, -i), weight_kg: 84 + 2 * Math.sin(i / 23) + 0.5 * Math.sin(i * 1.7) + 0.4 * Math.sin(i * 0.61) }));
const mapOf = (weights = year) => yearMap({ weights, sessions: [], peaks: [], timeOff: [], today: TODAY })!;
const ground = groundFrom(mapOf());
const [first, last] = [weekOf(ground.first), weekOf(ground.last)];
/** Years that went differently: up and down, a steady gain, a steady loss, and one held for months until seven kilos in the last three. */
const YEARS = [(ago: number) => 84 + 2 * Math.sin(ago / 23), (ago: number) => 90 - ago / 40, (ago: number) => 80 + ago / 40, (ago: number) => 78 + Math.max(0, 90 - ago) / 13].map((kilos) =>
  groundFrom(mapOf(year.map((e, ago) => ({ ...e, weight_kg: kilos(ago) + 0.5 * Math.sin(ago * 1.7) + 0.4 * Math.sin(ago * 0.61) })))),
);
/** A record a month, on a Monday and a Sunday by turns: the most the way through can go from side to side. */
const peaks = Array.from({ length: 12 }, (_, i) => (4 * i + 2) * 7 + (i % 2) * 6);
/** A screen, and where the flat map lies on it: a phone's whole year, and a desktop's weeks, longer than the screen. */
const SCREENS: [w: number, h: number, lie: Lie][] = [
  [393, 685, { x: 38, y: 116, w: 343, h: 390, dot: [1.6, 0] }],
  [1440, 825, { x: 446, y: -1400, w: 504, h: 3286, dot: [4.5, 5] }],
];
afterEach(() => vi.unstubAllGlobals());

describe("the camera", () => {
  it("begins and ends with the land where the flat map of it lies to half a pixel, whatever week it is over", () => {
    for (const [w, h, lie] of SCREENS) {
      for (const week of [first, 20.3, last]) {
        for (const sway of [true, false]) {
          const view = viewFrom(ground, { week, turn: 0, lift: 0 }, w, h, () => lie, sway);
          expect(view.tall).toBe(0);
          expect(view.dot).toEqual(lie.dot);
          // The oldest Monday is at the bottom left, and this week's Sunday at the top right.
          const [left, bottom] = project(view, [xOf(-0.5), 0, zOf(-0.5)], w, h);
          const [right, top] = project(view, [xOf(6.5), 0, zOf(ground.weeks - 0.5)], w, h);
          for (const [got, want] of [[left, lie.x], [bottom, lie.y + lie.h], [right, lie.x + lie.w], [top, lie.y]]) expect(Math.abs(got! - want!)).toBeLessThan(0.5);
        }
      }
    }
  });

  it("never goes into a hill, turned any way", () => {
    // Harder land than a year of weigh-ins makes: the most a day can stand off the trend, one after the other.
    const rough = groundFrom(mapOf(year.map((e, i) => ({ ...e, weight_kg: 84 + (i % 3 ? -1 : 4) * (i % 7 > 3 ? 1 : 0.3) }))));
    for (const g of [ground, { ...rough, peaks }]) {
      for (const [w, h, lie] of SCREENS) {
        for (let week = first; week <= last; week += 0.31) {
          for (const turn of [-1.6, -0.7, 0, 0.7, 1.6]) {
            const { eye } = viewFrom(g, { week, turn, lift: 1 }, w, h, () => lie, true);
            // Nor through the card, which can stand a sheet higher.
            expect(eye[1] - landAt(g, eye[0], eye[2]) - g.thick).toBeGreaterThan(1.5);
          }
        }
      }
    }
  });

  it("begins over land, not looking down past the edge of it", () => {
    for (const [w, h, lie] of SCREENS) {
      const view = viewFrom(ground, { week: first, turn: 0, lift: 1 }, w, h, () => lie, true);
      // The first day, down the middle of the screen.
      const z = zOf((ground.first + 3) / 7);
      expect(project(view, [view.eye[0], landAt(ground, view.eye[0], z), z], w, h)[1]).toBeGreaterThan(h);
    }
  });

  it("moves evenly, however the year went: far-off land never lurches from one frame to the next", () => {
    const frame = 0.0175;
    for (const g of YEARS) {
      for (const [w, h, lie] of SCREENS) {
        for (const turn of [0, 0.8]) {
          const far = (week: number) => {
            const view = viewFrom({ ...g, peaks }, { week, turn, lift: 1 }, w, h, () => lie, true);
            return project(view, [view.eye[0] - Math.sin(view.heading) * 40, 0, view.eye[2] - Math.cos(view.heading) * 40], w, h)[1];
          };
          let [a, b] = [far(first), far(first + frame)];
          let lurch = 0;
          for (let week = first + 2 * frame; week <= last; week += frame) {
            const c = far(week);
            lurch = Math.max(lurch, Math.abs(c - 2 * b + a));
            [a, b] = [b, c];
          }
          expect(lurch).toBeLessThan(1);
        }
      }
    }
  });

  it("knows which way to look for something so many px from the middle", () => {
    for (const [w, h, lie] of SCREENS) {
      const view = viewFrom(ground, { week: 20, turn: 0.4, lift: 1 }, w, h, () => lie, true);
      for (const px of [-90, 0, 60]) {
        const way = towards(view, px, h);
        // Far off, where the skyline is.
        const [x] = project(view, [view.eye[0] - Math.sin(way) * 40, view.eye[1] - 8, view.eye[2] - Math.cos(way) * 40], w, h);
        expect(Math.abs(x - w / 2 - px)).toBeLessThan(6);
      }
    }
  });
});

describe("the way through", () => {
  it("goes out towards a record, so that a phone has one on a Monday or a Sunday in view as it comes near", () => {
    const [w, h, lie] = SCREENS[0]!;
    for (const day of [20 * 7, 20 * 7 + 6]) {
      const at = [xOf(day % 7), groundAt(ground.heights, day % 7, 20), zOf(20)] as const;
      /** How many weeks of the way there it is in view for. */
      const seen = (g: typeof ground) => Array.from({ length: 40 }, (_, i) => project(viewFrom(g, { week: 10 + i / 4, turn: 0, lift: 1 }, w, h, () => lie, true), at, w, h)).filter(([x, , depth]) => depth < 18 && x > 0 && x < w).length / 4;
      expect(seen({ ...ground, peaks: [day] })).toBeGreaterThan(5);
    }
  });

  it("turns no faster than a slow bend, however the records lie", () => {
    const [w, h, lie] = SCREENS[0]!;
    const heading = (week: number) => viewFrom({ ...ground, peaks }, { week, turn: 0, lift: 1 }, w, h, () => lie, true).heading;
    for (let week = first; week < last; week += 0.2) expect(Math.abs(heading(week + 0.1) - heading(week)) / 0.1).toBeLessThan(0.25);
  });
});

describe("the skyline", () => {
  it("leaves the figure a quarter of the screen, however the year went", () => {
    for (const g of YEARS) {
      for (const [w, h, lie] of SCREENS) {
        for (let week = first; week <= last; week += 0.7) {
          const view = viewFrom(g, { week, turn: 0, lift: 1 }, w, h, () => lie, true);
          expect(skyline(g, view, towards(view, 55, h), h, 0.7) / h).toBeGreaterThan(0.22);
        }
      }
    }
  });

  it("is found to within a few px, all along the year, so a hill never hides the decimal point", () => {
    for (const [w, h, lie] of SCREENS) {
      for (let week = first; week < last - 1; week += 0.7) {
        const view = viewFrom(ground, { week, turn: 0, lift: 1 }, w, h, () => lie, true);
        const way = towards(view, 55, h);
        expect(skyline(ground, view, way, h, 0.7) - skyline(ground, view, way, h, 0.02)).toBeLessThan(4);
      }
    }
  });
});

describe("the ground", () => {
  it("goes on from a Sunday to the Monday after it", () => {
    for (const week of [3, 20, 40]) expect(groundAt(ground.heights, 7, week)).toBeCloseTo(groundAt(ground.heights, 0, week + 1), 9);
  });

  it("makes no spire of a slip of the finger, nor flat land of the rest of the year", () => {
    const slip = groundFrom(mapOf(year.map((e, i) => (i === 100 ? { ...e, weight_kg: 184 } : e))));
    const step = (g: typeof ground) => Math.max(...g.heights.map((y, i) => Math.abs(y - (g.heights[i - 1] ?? y))));
    expect(step(ground)).toBeGreaterThan(0.5);
    expect(step(slip)).toBeLessThan(8.5);
    // From six weeks before it back, every day stands where it would have, give or take a sheet.
    const off = ground.heights.slice(0, ground.last - 142).map((y, i) => Math.abs(y - slip.heights[i]!));
    expect(off.length).toBeGreaterThan(200);
    expect(Math.max(...off)).toBeLessThan(slip.thick);
  });

  it("tells each day's average over the 7 days ending on it, as Weight does, and none where nothing was weighed", () => {
    const map = mapOf([{ date: "2026-12-10", weight_kg: 80 }, { date: "2026-12-12", weight_kg: 82 }, { date: "2026-10-01", weight_kg: 90 }]);
    const line = averages(map, [{ date: "2026-10-01", weight_kg: 90 }, { date: "2026-12-10", weight_kg: 80 }, { date: "2026-12-12", weight_kg: 82 }]);
    const on = (date: string) => line[Math.round((Date.parse(date) - Date.parse(map.start)) / 864e5)];
    expect(["2026-09-30", "2026-10-01", "2026-10-07", "2026-10-08", "2026-12-10", "2026-12-12", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"].map(on)).toEqual([null, 90, 90, null, 80, 81, 81, 82, 82, null]);
  });

  it("is low where the weight hardly moved", () => {
    const tall = (g: typeof ground) => Math.max(...g.heights) - Math.min(...g.heights);
    expect(tall(ground)).toBeGreaterThan(5);
    expect(tall(groundFrom(mapOf(year.map((e, i) => ({ ...e, weight_kg: 80 + (i % 2) / 10 })))))).toBeLessThan(2);
  });
});

describe("the stack of card", () => {
  const SIZE = CORNER.reduce((a, b) => a + b);
  /** Where each number is in a corner's own. */
  const [U, V, Y, KILOS, UP, SUN, SHEET, DOWN] = [0, 1, 2, 3, 6, 7, 9, 10];
  const cuts = new Map<typeof ground, ReturnType<typeof laid>>();
  /** Each year is cut once, for all the tests: it takes a while. */
  const cut = (g: typeof ground) => {
    if (!cuts.has(g)) cuts.set(g, laid(g));
    return cuts.get(g)!;
  };
  const laid = (g: typeof ground) => {
    const { corners, order, top } = stackOf(g);
    const at = (corner: number, what: number) => corners[corner * SIZE + what]!;
    /** How much of a day the triangle that starts here covers: nothing, if it is of a cut face. */
    const wide = (t: number) => {
      const [a, b, c] = [order[t]!, order[t + 1]!, order[t + 2]!];
      return at(a, DOWN) < 0 ? Math.abs((at(b, U) - at(a, U)) * (at(c, V) - at(a, V)) - (at(c, U) - at(a, U)) * (at(b, V) - at(a, V))) / 2 : 0;
    };
    return { many: corners.length / SIZE, order, top, at, wide };
  };
  /** To a tenth of a kilo, as a scale gives it, so many a day lies on a line of the map: one year that goes up and down, and one that hardly does. */
  const [tenths, calm] = [1, 0.25].map((much) =>
    groundFrom(mapOf(year.map((e, i) => ({ ...e, weight_kg: Math.round(10 * (84 + much * (2 * Math.sin(i / 23) + 0.3 * Math.sin(i * 1.7 + 1) + 0.4 * Math.sin(i * 0.61)))) / 10 })))),
  ) as [typeof ground, typeof ground];
  beforeAll(() => [ground, ...YEARS, tenths, calm].forEach(cut), 60_000);

  it("lies over every day once, as far as the line the year ends on", () => {
    // Today on a Thursday, and on a Monday and a Sunday, which are at the ends of a row.
    for (const today of [TODAY, "2026-12-21", "2026-12-27"]) {
      const g = groundFrom(yearMap({ weights: year, sessions: [], peaks: [], timeOff: [], today })!);
      const { order, at, wide } = cut(g);
      const square = (u: number, v: number) => `${Math.floor((u + 0.5) * 8)} ${Math.floor((v + 0.5) * 8)}`;
      const laid = new Map<string, number>();
      for (let t = 0; t < order.length; t += 3) {
        const [a, b, c] = [order[t]!, order[t + 1]!, order[t + 2]!];
        const area = wide(t);
        if (area < 1e-9) continue;
        const key = square((at(a, U) + at(b, U) + at(c, U)) / 3, (at(a, V) + at(b, V) + at(c, V)) / 3);
        laid.set(key, (laid.get(key) ?? 0) + area);
      }
      expect(Math.max(...[...laid.values()].map((area) => Math.abs(area * 64 - 1)))).toBeLessThan(0.01);
      const missing: string[] = [];
      for (let day = g.first; day < g.last + 0.55; day += 0.05) for (let u = -0.49; u < 6.5; u += 0.24) if (!laid.has(square(u, (day - u) / 7))) missing.push(`${day.toFixed(2)} at ${u.toFixed(2)}`);
      expect(missing).toEqual([]);
    }
  });

  it("starts each sheet along its line on the flat map", () => {
    for (const g of [ground, ...YEARS, tenths, calm]) {
      const { many, at } = cut(g);
      const off: number[] = [];
      for (let i = 0; i < many; i++) if (at(i, DOWN) === 0) off.push(Math.abs(groundAt(g.kilos, at(i, U), at(i, V)) / g.step - at(i, SHEET)));
      off.sort((a, b) => a - b);
      // In shares of the way to the next line.
      expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(0.01);
      expect(off.at(-1)).toBeLessThan(0.15);
    }
  });

  it("bends the edge of a sheet without a corner that shows", () => {
    for (const g of [ground, ...YEARS, tenths, calm]) {
      const { many, order, at } = cut(g);
      /** The two corners a lip goes on to from each of its own. */
      const beside = new Int32Array(2 * many).fill(-1);
      for (let t = 0; t < order.length; t += 3) {
        // The first of a face's two triangles has both ends of its lip.
        const [a, b] = [order[t]!, order[t + 1]!];
        if (at(a, DOWN) !== 0 || at(b, DOWN) !== 0) continue;
        beside[2 * a + Number(beside[2 * a]! >= 0)] = b;
        beside[2 * b + Number(beside[2 * b]! >= 0)] = a;
      }
      let [corners, sharp] = [0, 0];
      for (let i = 0; i < many; i++) {
        const [a, b] = [beside[2 * i]!, beside[2 * i + 1]!];
        if (b < 0) continue;
        corners++;
        // How far it stands out from the straight way between the two beside it.
        const [x, z] = [(at(a, U) - at(i, U)) * ACROSS, (at(a, V) - at(i, V)) * ALONG];
        const [xx, zz] = [(at(b, U) - at(i, U)) * ACROSS, (at(b, V) - at(i, V)) * ALONG];
        if (Math.abs(x * zz - z * xx) / Math.hypot(x - xx, z - zz) > 0.01 * ACROSS) sharp++;
      }
      expect(corners).toBeGreaterThan(5000);
      expect(sharp / corners).toBeLessThan(0.001);
    }
  });

  it("ends no hill in a scrap of card, and no hollow in a pinhole", () => {
    for (const g of [...YEARS, tenths, calm]) {
      const { many, order, at, wide } = cut(g);
      // A piece is all the corners that triangles join, and a Sunday's edge is the next Monday's as well.
      const joined = Int32Array.from({ length: many }, (_, i) => i);
      const piece = (i: number) => {
        while (joined[i] !== i) i = joined[i] = joined[joined[i]!]!;
        return i;
      };
      const seam = new Map<string, number>();
      for (let i = 0; i < many; i++) {
        if (at(i, DOWN) >= 0 || Math.abs(at(i, U) - 3) !== 3.5) continue;
        const key = `${at(i, SHEET)} ${(at(i, V) + (at(i, U) > 0 ? 1 : 0)).toFixed(4)}`;
        joined[piece(i)] = piece(seam.get(key) ?? i);
        seam.set(key, i);
      }
      for (let t = 0; t < order.length; t += 3) if (at(order[t]!, DOWN) < 0) for (const other of [1, 2]) joined[piece(order[t + other]!)] = piece(order[t]!);

      const pieces = new Map<number, { size: number; beside: Set<"higher" | "lower" | "end of the year"> }>();
      for (let t = 0; t < order.length; t += 3) {
        if (at(order[t]!, DOWN) >= 0) continue;
        const it = pieces.get(piece(order[t]!)) ?? { size: 0, beside: new Set() };
        pieces.set(piece(order[t]!), it);
        it.size += wide(t);
        for (const i of order.subarray(t, t + 3)) {
          // Where a sheet starts, the corner on it is followed by the one below it, and those by the lip and the foot.
          if (i + 2 < many && at(i + 2, DOWN) >= 0) it.beside.add(at(i + 2, DOWN) === 0 ? "lower" : "higher");
          const day = at(i, V) * 7 + at(i, U);
          if (day < g.first + 1 || day > g.last - 1) it.beside.add("end of the year");
        }
      }
      const ends = [...pieces.values()].filter(({ beside }) => beside.size === 1).map(({ size }) => size);
      expect(ends.length).toBeGreaterThan(8);
      expect(Math.min(...ends)).toBeGreaterThan(0.12);
    }
  });

  it("is the same card at a Sunday's edge as at the next Monday's, where one year is laid beside another", () => {
    for (const g of [ground, ...YEARS, tenths, calm]) {
      const { many, at } = cut(g);
      const edge = new Map<string, string>();
      let [both, wrong] = [0, 0];
      for (let i = 0; i < many; i++) {
        if (at(i, DOWN) >= 0 || (at(i, U) !== -0.5 && at(i, U) !== 6.5) || (at(i, V) * 8) % 1) continue;
        const key = String(at(i, V) + (at(i, U) > 0 ? 1 : 0));
        const card = [Y, UP, SHEET].map((what) => at(i, what).toFixed(3)).join(" ");
        if (edge.has(key)) both++;
        if ((edge.get(key) ?? card) !== card) wrong++;
        edge.set(key, card);
      }
      expect(both).toBeGreaterThan(300);
      expect(wrong).toBe(0);
    }
  });

  it("tells the light where on its sheet a place is: 0 at its lip, 1 at the foot of the next, and half with neither about, however near the land comes to a line", () => {
    let [off, open] = [0, 0];
    for (const g of [ground, tenths, calm]) {
      const { many, at } = cut(g);
      const own = (i: number) => at(i, UP) - at(i, SHEET);
      const place = (i: number) => [Math.round((at(i, U) + 0.5) * 8), Math.round((at(i, V) + 1.5) * 8)] as const;
      const lips = new Uint8Array(57 * 8 * (g.weeks + 4));
      for (let i = 0; i < many; i++) {
        if (at(i, DOWN) !== 0) continue;
        off = Math.max(off, Math.abs(own(i - 2)), Math.abs(own(i - 1) - 1));
        const [a, b] = place(i);
        lips[b * 57 + a] = 1;
      }
      for (let i = 0; i < many; i++) {
        const [a, b] = place(i);
        if (at(i, DOWN) >= 0 || a < 5 || a > 51 || b < 5) continue;
        let near = false;
        for (let m = -5; m <= 5; m++) for (let n = -5; n <= 5; n++) near ||= lips[(b + m) * 57 + a + n] === 1;
        if (near) continue;
        open++;
        off = Math.max(off, Math.abs(own(i) - 0.5));
      }
    }
    expect(open).toBeGreaterThan(50);
    expect(off).toBeLessThan(1e-3);
  });

  it("is never more than a sheet off the land, and each face goes down by one sheet", () => {
    for (const g of [ground, ...YEARS]) {
      const { many, order, at } = cut(g);
      let [off, feet, wrong] = [0, 0, 0];
      for (let i = 0; i < many; i++) {
        if (at(i, DOWN) < 0) off = Math.max(off, Math.abs(at(i, Y) - groundAt(g.heights, at(i, U), at(i, V))) / g.thick);
        if (at(i, DOWN) !== 1) continue;
        feet++;
        // The lip over it is the corner made before it, at the same place.
        const same = at(i - 1, DOWN) === 0 && [SHEET, U, V].every((what) => at(i - 1, what) === at(i, what));
        const down = [at(i - 1, Y) - at(i, Y) - g.thick, at(i - 1, KILOS) - at(i, KILOS) - g.step / 2];
        if (!same || down.some((d) => Math.abs(d) > 1e-4)) wrong++;
      }
      expect(wrong).toBe(0);
      // By half, and by more only where a scrap was left off.
      expect(off).toBeGreaterThan(0.45);
      expect(off).toBeLessThan(1.05);
      expect(feet).toBeGreaterThan(5000);
      expect(order.reduce((a, b) => Math.max(a, b))).toBe(many - 1);
    }
  });

  /** Down a kilo twice, and four months at each: all of it on a line of the map. */
  const terraces = groundFrom(mapOf(year.map((e, ago) => ({ ...e, weight_kg: ago < 120 ? 78 : ago < 240 ? 79 : 80 }))));

  it("holds what stands on a day up on its own top", () => {
    for (const g of [ground, terraces]) {
      const { many, top, at } = cut(g);
      let [days, off] = [0, 0];
      for (let i = 0; i < many; i++) {
        const [u, v] = [at(i, U), at(i, V)];
        if (at(i, DOWN) >= 0 || u % 1 || v % 1 || v < 0) continue;
        days++;
        off = Math.max(off, Math.abs(at(i, Y) - top(u, v)));
      }
      expect(days).toBeGreaterThan(360);
      expect(off).toBeLessThan(1e-3);
    }
  });

  it("has no lip over the skyline that the figure's decimal point stands clear of", () => {
    for (const g of [ground, ...YEARS]) {
      const { many, at } = cut(g);
      for (const [w, h, lie] of SCREENS) {
        for (const week of [first + 3, 17, 30.4, 41]) {
          const view = viewFrom(g, { week, turn: 0, lift: 1 }, w, h, () => lie, true);
          const sky = skyline(g, view, towards(view, 55, h), h, 0.7);
          let highest = h;
          for (let i = 0; i < many; i++) {
            if (at(i, DOWN) !== 0) continue;
            const [x, y, depth] = project(view, [xOf(at(i, U)), at(i, Y), zOf(at(i, V))], w, h);
            // Further off it is too dark to see.
            if (depth > 3 && depth < 60 && Math.abs(x - w / 2 - 55) < 1) highest = Math.min(highest, y);
          }
          expect(sky - highest).toBeLessThan(5);
        }
      }
    }
  });

  it("is lit by a low sun, and level ground is dark only in the shadow of a hill", () => {
    const { many, at } = cut(ground);
    const sun: number[] = [];
    const level: number[] = [];
    for (let i = 0; i < many; i++) {
      sun.push(at(i, SUN));
      const [u, v] = [at(i, U), at(i, V)];
      const slope = (a: number, b: number) => groundAt(ground.heights, u + a, v + b) - groundAt(ground.heights, u - a, v - b);
      if (at(i, DOWN) < 0 && Math.abs(slope(0.1, 0)) < 0.01 && Math.abs(slope(0, 0.1)) < 0.01) level.push(at(i, SUN));
    }
    const most = (list: number[]) => list.reduce((a, b) => Math.max(a, b));
    expect(sun.reduce((a, b) => Math.min(a, b))).toBe(0);
    expect(most(sun)).toBeGreaterThan(0.6);
    expect(most(sun)).toBeLessThanOrEqual(1);
    expect(most(level)).toBeGreaterThan(0.3);
    expect(level.filter((lit) => lit < 0.05).length).toBeGreaterThan(5);
  });

  it("is one sheet, evenly lit, as long as the weight stayed the same, though that lies on a line of the map", () => {
    const held = groundFrom(mapOf(year.map((e) => ({ ...e, weight_kg: 80 }))));
    // Clear of the line, or rounding could put one day on the sheet above it and the next on the one below.
    expect(Math.min(...held.sheets.map((up) => up - Math.floor(up)))).toBeGreaterThan(1e-4);
    const level = cut(held);
    for (const what of [SHEET, SUN]) expect(new Set(Array.from({ length: level.many }, (_, i) => level.at(i, what).toFixed(3))).size).toBe(1);
    const { many, at } = cut(terraces);
    for (const [from, to] of [[3, 15], [21, 32], [38, 49]]) {
      const sheets = new Set<number>();
      for (let i = 0; i < many; i++) if (at(i, V) > from! && at(i, V) < to!) sheets.add(at(i, SHEET));
      expect(sheets.size).toBe(1);
    }
  });

  it("stays small enough for a phone, whatever was typed", () => {
    const wild = groundFrom(mapOf(year.map((e, i) => ({ ...e, weight_kg: 200 + 180 * Math.sin(i * i) }))));
    expect(cut(wild).many).toBeLessThan(6e5);
  });
});

describe("the shaders", () => {
  // Nothing here can compile them, and with one slip there would be no flight at all.
  it("have every number the way GLSL takes it, and hand on what they are asked for", () => {
    for (const thick of [ground.thick, 1]) {
      for (const [vertex, fragment] of Object.values(shaders(ground, thick))) {
        for (const source of [vertex, fragment]) {
          const code = source.replace(/\/\/.*|^#.*|layout\(.*?\)/gm, "").replace(/\de-\d+/g, "1.");
          expect(code).not.toMatch(/undefined|NaN|Infinity|object/);
          // 2 is a whole number there, and refused where it wants 2.0.
          expect(code.match(/(?<![\w.])\d+(?![\w.])/g)).toBeNull();
          for (const [open, close] of ["()", "{}", "[]"]) expect(code.split(open!)).toHaveLength(code.split(close!).length);
        }
        const names = (source: string, way: string) => [...source.matchAll(new RegExp(`\\b${way} (\\w+) ([^;(]+);`, "g"))].flatMap(([, kind, list]) => list!.split(", ").map((name) => `${kind} ${name}`));
        expect(names(fragment, "in")).toEqual(names(vertex, "out"));
      }
    }
  });
});

describe("how sharp it is drawn", () => {
  const after = (sharp: (ms: number) => number, ms: number, frames = 24) => Array.from({ length: frames }, () => sharp(ms)).at(-1)!;

  it("is less on a phone that is slow, for as long as that helps", () => {
    const sharp = sharpness();
    expect(after(sharp, 16)).toBe(1);
    expect(after(sharp, 40)).toBe(0.75);
    expect(after(sharp, 30)).toBe(0.5625);
    expect(after(sharp, 18)).toBe(0.5625);
  });

  it("is less on one that takes a fifth of a second a frame as well", () => {
    const sharp = sharpness();
    expect(after(sharp, 200)).toBe(0.75);
    expect(after(sharp, 120)).toBe(0.5625);
  });

  it("isn't less for one long wait, as for the first picture", () => {
    const sharp = sharpness();
    sharp(400);
    expect(after(sharp, 16.7, 100)).toBe(1);
    // Every other frame late is slow, though.
    let scale = 1;
    for (let i = 0; i < 24; i++) scale = sharp(i % 2 ? 16.7 : 33.4);
    for (let i = 0; i < 24; i++) scale = sharp(i % 2 ? 16.7 : 33.4);
    expect(scale).toBe(0.75);
  });

  it("goes back up for good when it was no help, and takes a hidden tab for no slow frame", () => {
    const sharp = sharpness();
    after(sharp, 33);
    expect(after(sharp, 33)).toBe(1);
    expect(after(sharp, 90, 240)).toBe(1);
    const hidden = sharpness();
    after(hidden, 16, 10);
    hidden(60_000);
    expect(after(hidden, 16, 48)).toBe(1);
  });
});

describe("whether there is anything to fly over", () => {
  it("takes three weeks, five weigh-ins and a device that can draw them", () => {
    const [few, short] = [year.filter((_, i) => i % 90 === 0), year.slice(0, 20)];
    expect(canFly(mapOf(), year)).toBe(false);
    vi.stubGlobal("WebGL2RenderingContext", class {});
    expect(canFly(mapOf(), year)).toBe(true);
    expect(few).toHaveLength(5);
    expect(canFly(mapOf(few), few)).toBe(true);
    expect(canFly(mapOf(few.slice(1)), few.slice(1))).toBe(false);
    expect(canFly(mapOf(short), short)).toBe(false);
  });
});
