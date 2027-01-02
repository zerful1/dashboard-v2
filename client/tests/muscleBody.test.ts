import { describe, it, expect } from "vitest";
import { MUSCLES, type Muscle } from "@dashboard/shared";
import { BODIES, muscleAt, ringsOf, standing, TALL, type BodyView } from "../src/features/gym/muscles/body";
import { mapLayout, mapMost, pointersTo, spread, type Pointer } from "../src/features/gym/muscles/pointers";

const SEXES = ["male", "female"] as const;
const SIDES = ["front", "back"] as const;

describe.each(SEXES)("the %s body", (sex) => {
  it("has every muscle, on one side or both", () => {
    const drawn = new Set(SIDES.flatMap((side) => BODIES[sex][side].shapes.map(([m]) => m)));
    expect([...drawn].sort()).toEqual([...MUSCLES].sort());
  });

  it.each(SIDES)("ends each pointer on the muscle it names, from the %s", (side) => {
    const view = BODIES[sex][side];
    const at = Object.entries(view.at);
    expect(at.length).toBeGreaterThan(5);
    for (const [muscle, [x, y]] of at) expect([muscle, muscleAt(view, x, y, 0)]).toEqual([muscle, muscle]);
  });

  it.each(SIDES)("stands inside its own width and height, from the %s", (side) => {
    const { outline, shapes, width } = BODIES[sex][side];
    const points = [outline, ...shapes.map(([, d]) => d)].flatMap(ringsOf).flat();
    // Points are whole numbers, so one can round half a unit past the edge.
    expect(Math.max(...points.map(([x]) => Math.abs(x)))).toBeLessThanOrEqual(width / 2 + 0.5);
    expect(Math.min(...points.map(([, y]) => y))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...points.map(([, y]) => y))).toBeLessThanOrEqual(TALL);
  });

  // The source counts the shins as calf, and most of the female's upper trapezius as the middle of the back.
  it("leaves the shins to no muscle, and ends the traps where the other body does", () => {
    const { front, back } = BODIES[sex];
    const shin = ringsOf(front.plain)[0]!;
    const [xs, ys] = [shin.map(([x]) => x), shin.map(([, y]) => y)];
    const middle = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] as const;
    expect(middle[1]).toBeGreaterThan(1400);
    expect(muscleAt(front, ...middle, 0)).toBeNull();
    const lowest = Math.max(...back.shapes.filter(([m]) => m === "traps").flatMap(([, d]) => ringsOf(d)).flat().map(([, y]) => y));
    expect(lowest).toBeGreaterThan(420);
    expect(lowest).toBeLessThan(490);
  });

  // The source takes the outer hip down to the knee, over the outer quad, which then looked untrained after leg presses.
  it("ends the outer hip a third of the way down the thigh, with the quads below it on both sides", () => {
    for (const side of SIDES) {
      const shape = (muscle: Muscle) => BODIES[sex][side].shapes.filter(([m]) => m === muscle).flatMap(([, d]) => ringsOf(d));
      expect(Math.max(...shape("abductors").flat().map(([, y]) => y))).toBeLessThan(1170);
      const outer = shape("quads").sort((a, b) => Math.max(...b.map(([x]) => x)) - Math.max(...a.map(([x]) => x)))[0]!;
      expect(Math.min(...outer.map(([, y]) => y))).toBeLessThan(1130);
      expect(Math.max(...outer.map(([, y]) => y))).toBeGreaterThan(1220);
    }
  });

  it("keeps the two shoulder dots apart at a phone's size", () => {
    const { "front-delts": a, "side-delts": b } = BODIES[sex].front.at;
    expect(Math.hypot(a![0] - b![0], a![1] - b![1]) * (305 / TALL)).toBeGreaterThan(14);
  });

  it("puts the two sides in the middle of the room it is given", () => {
    const { front, back } = standing(sex, 353, 400, 20);
    const half = (side: "front" | "back") => (BODIES[sex][side].width * 400) / TALL / 2;
    expect(front - half("front")).toBeCloseTo(353 - back - half("back"));
    expect(back - half("back") - (front + half("front"))).toBeCloseTo(20);
  });
});

describe("a tap on the body", () => {
  // Two squares, 10 wide and 20 apart.
  const view: BodyView = { width: 100, outline: "", plain: "", at: {}, shapes: [["chest", "M0 0l10 0 0 10-10 0z"], ["abs", "M30 0l10 0 0 10-10 0z"]] };

  it("is on the muscle under it", () => {
    expect(muscleAt(view, 5, 5, 0)).toBe("chest");
    expect(muscleAt(view, 35, 5, 0)).toBe("abs");
  });

  it("goes to the nearest when it just misses, and to none from further off", () => {
    expect(muscleAt(view, 17, 5, 14)).toBe("chest");
    expect(muscleAt(view, 23, 5, 14)).toBe("abs");
    expect(muscleAt(view, 5, 30, 14)).toBeNull();
  });

  it("goes only to the muscles asked about", () => {
    expect(muscleAt(view, 8, 5, 25, ["abs", "lats"])).toBe("abs");
    expect(muscleAt(view, 8, 5, 14, ["abs", "lats"])).toBeNull();
  });
});

describe("room between the numbers", () => {
  it("leaves each where it wants to be when none are too close", () => {
    expect(spread([10, 50, 90], 20, 0, 200)).toEqual([10, 50, 90]);
  });

  it("moves those that are, each by as little as will do", () => {
    expect(spread([50, 50], 20, 0, 200)).toEqual([40, 60]);
    expect(spread([10, 50, 55, 120], 20, 0, 200)).toEqual([10, 42.5, 62.5, 120]);
  });

  it("stays between the top and the bottom", () => {
    expect(spread([0, 0, 0], 20, 10, 200)).toEqual([10, 30, 50]);
    expect(spread([190, 195, 199], 20, 10, 200)).toEqual([160, 180, 200]);
  });
});

describe("pointing at the muscles", () => {
  // The window, and the map's own width in it.
  const SCREENS = [
    { name: "the smallest phone", view: { w: 320, h: 568 }, w: 280 },
    { name: "a phone", view: { w: 393, h: 793 }, w: 353 },
    { name: "a large phone", view: { w: 430, h: 932 }, w: 390 },
    { name: "a phone on its side", view: { w: 852, h: 393 }, w: 812 },
    { name: "a small phone on its side", view: { w: 667, h: 375 }, w: 627 },
    { name: "a narrow window", view: { w: 600, h: 700 }, w: 560 },
    { name: "a tablet", view: { w: 820, h: 1180 }, w: 780 },
    { name: "a small tablet on its side", view: { w: 1024, h: 768 }, w: 594 },
    { name: "a tablet on its side", view: { w: 1180, h: 820 }, w: 736 },
    { name: "a laptop", view: { w: 1280, h: 720 }, w: 723 },
    { name: "a short window on a laptop", view: { w: 1366, h: 650 }, w: 774 },
    { name: "a desktop", view: { w: 1440, h: 900 }, w: 818 },
  ];
  const layout = (sex: "male" | "female", { view, w }: (typeof SCREENS)[number]) => mapLayout(sex, w, mapMost(view.w >= 1024, view), 16);
  const point = (muscles: readonly Muscle[], sex: "male" | "female", screen: (typeof SCREENS)[number]) => {
    const { h, middle, side, room } = layout(sex, screen);
    return pointersTo(new Set(muscles), sex, { h, ...middle, left: side, right: screen.w - side, room });
  };

  it.each(SEXES)("reaches every muscle of the %s body once, from the side it is on", (sex) => {
    const all = point(MUSCLES, sex, SCREENS[1]!);
    expect(all.map((p) => p.muscle).sort()).toEqual([...MUSCLES].sort());
    for (const { muscle, side } of all) expect(Object.keys(BODIES[sex][side].at)).toContain(muscle);
    expect(point(["lats"], sex, SCREENS[1]!)).toHaveLength(1);
    expect(point([], sex, SCREENS[1]!)).toEqual([]);
  });

  /** The corners of a pointer's path. */
  const corners = ({ path }: Pointer): [number, number][] => {
    const n = path.match(/-?[\d.]+/g)!.map(Number);
    return n.length === 5 ? [[n[0]!, n[1]!], [n[2]!, n[1]!], [n[3]!, n[4]!]] : [[n[0]!, n[1]!], [n[2]!, n[3]!]];
  };
  const turn = (a: number[], b: number[], c: number[]) => Math.sign((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!));
  const cross = (p: Pointer, q: Pointer) => {
    const [a, b] = [corners(p), corners(q)];
    return a.slice(1).some((_, i) => b.slice(1).some((__, j) =>
      turn(a[i]!, a[i + 1]!, b[j]!) !== turn(a[i]!, a[i + 1]!, b[j + 1]!) && turn(b[j]!, b[j + 1]!, a[i]!) !== turn(b[j]!, b[j + 1]!, a[i + 1]!)));
  };

  /** How far a point lies from a pointer's line. */
  const clear = ({ x, y }: { x: number; y: number }, p: Pointer) => {
    const c = corners(p);
    return Math.min(...c.slice(1).map(([bx, by], i) => {
      const [ax, ay] = c[i]!;
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(x - ax - t * dx, y - ay - t * dy);
    }));
  };

  // Nearer than 8 px, a line looks as if it ended at the dot it only passes. Leaving one muscle out moves the rest.
  it.each(SCREENS)("crosses no two lines on $name, and keeps each clear of the other dots, whichever muscles were worked", (screen) => {
    const wrong: string[] = [];
    for (const sex of SEXES) {
      for (const side of SIDES) {
        const those = point(MUSCLES, sex, screen).filter((p) => p.side === side).map((p) => p.muscle);
        for (let set = 1; set < 2 ** those.length; set++) {
          const lines = point(those.filter((_, i) => (set >> i) & 1), sex, screen);
          lines.forEach((a, i) => lines.forEach((b, j) => {
            if (i !== j && clear(a.spot, b) < 8) wrong.push(`${sex} ${b.muscle} past ${a.muscle}`);
            if (i < j && cross(a, b)) wrong.push(`${sex} ${a.muscle} over ${b.muscle}`);
          }));
        }
      }
    }
    expect([...new Set(wrong)]).toEqual([]);
  });

  it("draws the numbers larger for a reader with larger text, as far as the next number", () => {
    const type = (rem: number) => mapLayout("male", 353, 328, rem).type;
    expect(type(16)).toBe(22);
    expect(type(20)).toBeCloseTo(27.5);
    expect(type(32)).toBeLessThan(mapLayout("male", 353, 328, 32).room);
    // A smaller size is left alone: a number is read from further off than a sentence.
    expect(type(12)).toBe(22);
  });

  it("names the muscles wherever a desktop's layout is used, and has only numbers on a phone", () => {
    for (const screen of SCREENS) {
      const { named, text } = layout("male", screen);
      if (screen.view.w >= 1024) expect([screen.name, named, text * 0.875 >= 12]).toEqual([screen.name, true, true]);
      if (screen.view.w < 500) expect([screen.name, named]).toEqual([screen.name, false]);
    }
  });

  // On a phone on its side the last numbers once stood under the feet, over the figure there.
  // Hard against the edge of the glass they are cramped, but the smallest phone has no px to spare.
  it("leaves a phone's numbers a little more room than they need", () => {
    const side = (w: number) => mapLayout("male", w, 328, 16).side;
    expect([side(280), side(335), side(353)]).toEqual([21, 25, 25]);
  });

  it.each(SCREENS)("keeps the numbers apart, big enough to press and beside the body on $name", (screen) => {
    for (const sex of SEXES) {
      const { h, room, type } = layout(sex, screen);
      expect(room).toBeGreaterThanOrEqual(26);
      expect(type).toBeLessThan(room);
      for (const side of SIDES) {
        const ys = point(MUSCLES, sex, screen).filter((p) => p.side === side).map((p) => p.y);
        for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(room - 0.001);
        expect(ys[0]).toBeGreaterThanOrEqual(room / 2 - 0.001);
        expect(ys.at(-1)).toBeLessThanOrEqual(h - room / 2 + 0.001);
      }
    }
  });
});
