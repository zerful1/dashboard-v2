import { afterEach, describe, expect, it, vi } from "vitest";
import { shiftISO } from "@dashboard/shared";
import { canFly, yearMap } from "../src/features/year/yearMap";
import { averages, groundAt, groundFrom, weekOf } from "../src/features/year/flight/ground";
import { landAt, project, skyline, towards, viewFrom, xOf, zOf, type Lie } from "../src/features/year/flight/camera";
import { mesh, sharpness } from "../src/features/year/flight/scene";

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
    for (const g of [ground, rough]) {
      for (const [w, h, lie] of SCREENS) {
        for (let week = first; week <= last; week += 0.31) {
          for (const turn of [-1.6, -0.7, 0, 0.7, 1.6]) {
            const { eye } = viewFrom(g, { week, turn, lift: 1 }, w, h, () => lie, true);
            expect(eye[1] - landAt(g, eye[0], eye[2])).toBeGreaterThan(1.5);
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
            const view = viewFrom(g, { week, turn, lift: 1 }, w, h, () => lie, true);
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

  it("makes no spire of a slip of the finger", () => {
    const slip = groundFrom(mapOf(year.map((e, i) => (i === 100 ? { ...e, weight_kg: 184 } : e))));
    const step = (g: typeof ground) => Math.max(...g.heights.map((y, i) => Math.abs(y - (g.heights[i - 1] ?? y))));
    expect(step(ground)).toBeGreaterThan(0.5);
    expect(step(slip)).toBeLessThan(7);
  });

  it("tells each day's average over the 7 days ending on it, as Weight does, and none where nothing was weighed", () => {
    const map = mapOf([{ date: "2026-12-10", weight_kg: 80 }, { date: "2026-12-12", weight_kg: 82 }, { date: "2026-10-01", weight_kg: 90 }]);
    const line = averages(map, [{ date: "2026-10-01", weight_kg: 90 }, { date: "2026-12-10", weight_kg: 80 }, { date: "2026-12-12", weight_kg: 82 }]);
    const on = (date: string) => line[Math.round((Date.parse(date) - Date.parse(map.start)) / 864e5)];
    expect(["2026-09-30", "2026-10-01", "2026-10-07", "2026-10-08", "2026-12-10", "2026-12-12", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"].map(on)).toEqual([null, 90, 90, null, 80, 81, 81, 82, 82, null]);
  });

  it("lights some hills and leaves others in their shadow, with every corner a point there is", () => {
    const { points, corners } = mesh(ground, 4);
    const sun = points.filter((_, i) => i % 3 === 2);
    expect(Math.min(...sun)).toBe(0);
    expect(Math.max(...sun)).toBeGreaterThan(0.6);
    expect(Math.max(...sun)).toBeLessThanOrEqual(1);
    expect(corners.reduce((a, b) => Math.max(a, b))).toBe(points.length / 3 - 1);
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
