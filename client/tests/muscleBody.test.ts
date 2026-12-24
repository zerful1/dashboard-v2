import { describe, it, expect } from "vitest";
import { MUSCLES, type Muscle } from "@dashboard/shared";
import { BODIES, muscleAt, ringsOf, standing, TALL, type BodyView } from "../src/features/gym/muscles/body";
import { mapLayout, pointersTo, spread, type Pointer } from "../src/features/gym/muscles/pointers";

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

  it("goes to the next one along when the nearest is not wanted", () => {
    expect(muscleAt(view, 8, 5, 25, "chest")).toBe("abs");
    expect(muscleAt(view, 8, 5, 14, "chest")).toBeNull();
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
  // The map's own width, and the most height MuscleMap gives it there.
  const SCREENS = [
    { name: "the smallest phone", w: 280, most: 280 },
    { name: "a phone", w: 353, most: 305 },
    { name: "a large phone", w: 390, most: 359 },
    { name: "a phone on its side", w: 812, most: 280 },
    { name: "a narrow window", w: 560, most: 280 },
    { name: "a tablet", w: 740, most: 423 },
    { name: "a laptop", w: 560, most: 396 },
    { name: "a desktop", w: 819, most: 495 },
  ];
  const layout = (sex: "male" | "female", { w, most }: (typeof SCREENS)[number]) => mapLayout(sex, w, most, 16);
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

  it.each(SCREENS)("crosses no two lines on $name, whichever muscles were worked", (screen) => {
    const crossed: string[] = [];
    for (const sex of SEXES) {
      // All of them, and all but one or two: leaving one out moves the rest.
      const without = [[], ...MUSCLES.map((a) => [a]), ...MUSCLES.flatMap((a, i) => MUSCLES.slice(i + 1).map((b) => [a, b]))];
      for (const out of without) {
        const lines = point(MUSCLES.filter((m) => !out.includes(m)), sex, screen);
        lines.forEach((p, i) => lines.slice(i + 1).forEach((q) => { if (cross(p, q)) crossed.push(`${sex} ${p.muscle} ${q.muscle}, without ${out.join(" ")}`); }));
      }
    }
    expect(crossed).toEqual([]);
  });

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

  // Nearer than this, a line looks as if it ended at the dot it only passes.
  it.each(SCREENS)("keeps every line clear of the other muscles' dots on $name, whichever were worked", (screen) => {
    const close: string[] = [];
    for (const sex of SEXES) {
      for (const side of SIDES) {
        const those = point(MUSCLES, sex, screen).filter((p) => p.side === side).map((p) => p.muscle);
        for (let set = 1; set < 2 ** those.length; set++) {
          const lines = point(those.filter((_, i) => (set >> i) & 1), sex, screen);
          for (const a of lines) for (const b of lines) if (a !== b && clear(a.spot, b) < 8) close.push(`${sex} ${b.muscle} past ${a.muscle}`);
        }
      }
    }
    expect([...new Set(close)]).toEqual([]);
  });

  // On a phone on its side the last numbers once stood under the feet, over the figure there.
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
