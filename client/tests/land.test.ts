import { describe, it, expect } from "vitest";
import { shiftISO } from "@dashboard/shared";
import { LAND_WEEKS, heightAt, landFrom } from "../src/land/field";
import { cell, linked, sample, type Piece } from "../src/land/contour";
import { planWholeMap } from "../src/land/draw";
import { boxOf, GAP_Y, placeIndex } from "../src/land/places";
import { setName, sizeToFit } from "../src/land/letters";

const TODAY = "2026-12-23"; // a Wednesday
const START = shiftISO("2026-12-21", -7 * (LAND_WEEKS - 1));
/** A weigh-in on each of the last `n` days. */
const weighIns = (n: number, kg: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => ({ date: shiftISO(TODAY, -i), weight_kg: kg(i) }));

describe("the land", () => {
  it("puts each weigh-in on its own weekday and week", () => {
    const land = landFrom([...weighIns(10, () => 80), { date: START, weight_kg: 90 }], TODAY);
    expect(land.heights).toHaveLength(LAND_WEEKS * 7);
    expect(land.heights[0]).toBe(90);
    expect(land.heights[(LAND_WEEKS - 1) * 7 + 2]).toBe(80); // today, the third day of the last week
    expect(land.firstWeek).toBe(0);
  });

  it("joins the days between two weigh-ins with a slope, and holds the last one", () => {
    const land = landFrom(
      [START, shiftISO(START, 4), ...[8, 12, 16].map((d) => shiftISO(START, d))].map((date, i) => ({ date, weight_kg: 80 + i * 4 })),
      TODAY,
    );
    expect(land.heights.slice(0, 5)).toEqual([80, 81, 82, 83, 84]);
    expect(land.heights.at(-1)).toBe(96);
  });

  it("stands in for an account with next to nothing logged, the same way every time", () => {
    const none = landFrom([], TODAY);
    expect(landFrom(weighIns(4, () => 80), shiftISO(TODAY, 0))).toEqual(none);
    expect(new Set(none.heights).size).toBeGreaterThan(50);
    // No weight may be read off invented ground.
    expect(none.firstWeek).toBe(LAND_WEEKS);
  });

  it("invents only the weeks before the first weigh-in, and says where they end", () => {
    const land = landFrom(weighIns(10, (i) => 80 + i), TODAY);
    expect(land.firstWeek).toBe(LAND_WEEKS - 2); // ten days back is the Monday before last
    const first = land.heights.lastIndexOf(89);
    expect(Math.abs(land.heights[first - 1]! - 89)).toBeLessThan(2); // no cliff where the two meet
  });

  it("ignores weigh-ins older than the weeks it shows", () => {
    const recent = weighIns(30, (i) => 80 + (i % 3));
    expect(landFrom([...recent, { date: "2020-01-01", weight_kg: 300 }], TODAY)).toEqual(landFrom(recent, TODAY));
  });

  it("spaces the lines by the ground, so a steady weight has as much to look at as a moving one", () => {
    const wave = (size: number) => landFrom(weighIns(119, (i) => 80 + size * Math.sin(i * 1.7)), TODAY).step;
    expect(wave(0.1)).toBeLessThan(wave(0.5));
    expect(wave(0.5)).toBeLessThan(wave(3));
  });

  it("is smooth, and carries on past its edge", () => {
    const land = landFrom(weighIns(119, () => 80), TODAY);
    expect(heightAt(land, 3.4, 8.2)).toBeCloseTo(80);
    expect(heightAt(land, -5, LAND_WEEKS + 5)).toBeCloseTo(80);
  });
});

describe("contours", () => {
  it("draws a line where the ground crosses each interval, and none on flat ground", () => {
    const lines: number[][] = [];
    const slope = sample(1, 1, (x) => x); // rises from 0 to 1, left to right
    cell(slope, 0, 0, 0.4, (...l) => lines.push(l));
    expect(lines.map((l) => l[0])).toEqual([1, 2]); // 0.4 and 0.8; the line at 0 only touches the edge
    expect(lines[0]![1]).toBeCloseTo(0.4);
    cell(sample(1, 1, () => 5.1), 0, 0, 0.4, (...l) => lines.push(l));
    expect(lines).toHaveLength(2);
  });
});

describe("joining a line's pieces", () => {
  it("makes one line of the pieces that meet, whatever order and way round they come", () => {
    expect(linked([[2, 0, 3, 1], [1, 0, 0, 0], [9, 9, 8, 9], [1, 0, 2, 0]])).toEqual([
      [[0, 0], [1, 0], [2, 0], [3, 1]],
      [[9, 9], [8, 9]],
    ]);
  });

  it("ends a ring where it began", () => {
    const [ring, ...rest] = linked([[0, 0, 1, 0], [1, 1, 0, 0], [1, 0, 1, 1]]);
    expect(rest).toEqual([]);
    expect(ring).toHaveLength(4);
    expect(ring![0]).toEqual(ring!.at(-1));
  });

  it("keeps every piece of a real hill, each once", () => {
    // Round, and flat before it reaches the sides: its lines are four whole rings.
    const hill = sample(20, 20, (x, y) => -Math.min(8.9, Math.hypot(x - 9.8, y - 10.1)));
    const pieces: Piece[] = [];
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) cell(hill, x, y, 2, (_l, ...p) => pieces.push(p));
    const lines = linked(pieces);
    expect(lines.reduce((n, l) => n + l.length - 1, 0)).toBe(pieces.length);
    expect(lines).toHaveLength(4);
    for (const line of lines) expect(line[0]).toEqual(line.at(-1));
  });
});

describe("the map", () => {
  const phone = { w: 390, h: 844, wide: false };
  const onItsSide = { w: 844, h: 390, wide: false };
  it.each([["upright", phone], ["on its side", onItsSide]])("keeps every page inside one country, none on top of another (%s)", (_name, phone) => {
    const boxes = Array.from({ length: 7 }, (_, i) => boxOf(i, phone));
    for (const b of boxes) {
      expect(b.x + phone.w).toBeLessThan(b.world.w);
      expect(b.y + phone.h).toBeLessThan(b.world.h);
    }
    expect(new Set(boxes.map((b) => `${b.x},${b.y}`)).size).toBe(7);
  });

  // Three rows of a map that low had no room for the road: it ran through the words.
  it("leaves the road room under each page's words on a phone on its side", () => {
    const { world } = boxOf(0, onItsSide);
    const { s } = planWholeMap(world, { w: onItsSide.w, h: onItsSide.h - 108 });
    // From a page's top to the bottom of its words, then the road half way over the gap to the next row.
    expect((onItsSide.h + GAP_Y / 2) * s).toBeGreaterThan(14 + 92 * s + 51);
  });

  it("stands an address with no page of its own at Home", () => {
    expect(placeIndex("/gym")).toBe(2);
    expect(placeIndex("/nowhere")).toBe(0);
  });
});

describe("setting a name", () => {
  it("fills the width it is given", () => {
    const size = sizeToFit("Settings", 350, 0.06);
    const s = setName("Settings", size, 0.06);
    expect(s.letters.join("")).toBe("SETTINGS");
    expect(s.width - 0.06 * size).toBeCloseTo(350);
    expect(s.xs[0]).toBe(0);
  });
});
