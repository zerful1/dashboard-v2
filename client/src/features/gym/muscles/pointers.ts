import type { Muscle, Sex } from "@dashboard/shared";
import type { Viewport } from "@/hooks/useViewport";
import { deskNameSize, isShort } from "@/land/PlaceName";
import { BODIES, standing, TALL, type Side } from "./body";

/**
 * Which muscles are pointed at from each side, and how far below (or above) its dot each number would like to stand, in the
 * body's units. Found together with the dots (POINT_AT in client/scripts/muscle-bodies.mjs), so one can't be moved alone.
 */
const FROM: Record<Side, Partial<Record<Muscle, number>>> = {
  front: { chest: -64, "front-delts": -13, "side-delts": -11, biceps: 23, forearms: 72, obliques: 72, abs: 112, quads: 72, adductors: 100 },
  back: { traps: -17, "upper-back": -126, "rear-delts": -44, triceps: 69, lats: 33, "lower-back": 54, glutes: 101, abductors: 63, hamstrings: -10, calves: 59 },
};

/** The most numbers there can be on one side. */
const MOST = Math.max(...Object.values(FROM).map((side) => Object.keys(side).length));
/** The least room the bodies are left between the names, in px. */
const BODY_ROOM = 330;
/** The room a muscle's name and number take beside them, for each px of the reader's text size, and the usual size. */
const NAME = 9.4;
const TEXT = 16;
/** Names are a little smaller where there is no room for the usual size, down to this. With less there are only numbers. */
const SMALLEST = 13.5;

/** The most height for the bodies. On a phone the chosen muscle's figures must still show under them; on a desktop, below the page's name, the feet must. */
export const mapMost = (wide: boolean, view: Viewport): number =>
  wide ? Math.max(320, Math.min(700, view.h - deskNameSize(view) * 0.764 - (isShort(view) ? 250 : 290))) : Math.max(280, Math.min(460, view.h * 0.385));

/** How the map fills `w` px by `most`: the bodies' height and the middle of each, and the room for the numbers on either side. */
export function mapLayout(sex: Sex, w: number, most: number, rem: number) {
  // Names grow with the reader's text size as far as there is room.
  const text = Math.min(rem, (w - BODY_ROOM) / 2 / NAME);
  const named = text >= Math.min(rem, SMALLEST);
  // Room beside the bodies, between them, and from one number to the next.
  const { side, between, room, type } = named ? { side: Math.round(text * NAME), between: 26, room: 38, type: 30 * Math.min(1, text / TEXT) } : w > 480 ? { side: 44, between: 16, room: 32, type: 27 } : { side: w < 320 ? 21 : 25, between: 4, room: 32, type: 22 };
  // Without names the numbers grow with it instead, as far as the next number.
  const wish = named ? type : type * Math.max(1, rem / TEXT);
  const h = Math.floor(Math.min(most, ((w - 2 * side - between) / (BODIES[sex].front.width + BODIES[sex].back.width)) * TALL));
  // A phone on its side has no height for that much room, and the last numbers would stand under the feet.
  const fits = Math.min(room, h / MOST);
  return { named, text, side, h, room: fits, type: Math.min(wish, fits * 0.88), middle: standing(sex, w, h, between) };
}

export interface Pointer {
  muscle: Muscle;
  side: Side;
  /** The height of its number, and of the line's level part. */
  y: number;
  /** Where the line ends, on the muscle. */
  spot: { x: number; y: number };
  path: string;
}

/** Wishes moved until they stand at least `room` apart, each as near its own as the rest allow. Wishes come in order. */
export function spread(wishes: readonly number[], room: number, top: number, bottom: number): number[] {
  // Neighbours that would overlap become one block, which stands at the mean of what its members wanted.
  const blocks: { sum: number; count: number }[] = [];
  const mean = (b: { sum: number; count: number }) => b.sum / b.count;
  wishes.forEach((w, i) => {
    blocks.push({ sum: w - i * room, count: 1 });
    while (blocks.length > 1 && mean(blocks[blocks.length - 2]!) > mean(blocks[blocks.length - 1]!)) {
      const last = blocks.pop()!;
      const into = blocks[blocks.length - 1]!;
      into.sum += last.sum;
      into.count += last.count;
    }
  });
  const end = Math.max(top, bottom - (wishes.length - 1) * room);
  return blocks.flatMap((b) => Array.from({ length: b.count }, () => Math.max(top, Math.min(end, mean(b))))).map((y, i) => y + i * room);
}

/** The line from each number to its muscle: level, then down or up at 45 degrees, like the trail's road. */
export function pointersTo(
  muscles: ReadonlySet<Muscle>,
  sex: Sex,
  { h, front, back, left, right, room }: {
    /** The bodies' height, and the middle of each. */
    h: number;
    front: number;
    back: number;
    /** Where the lines start, on either side. */
    left: number;
    right: number;
    /** The least from one number to the next. */
    room: number;
  },
): Pointer[] {
  const k = h / TALL;
  return (["front", "back"] as const).flatMap((side) => {
    const [middle, start, out] = side === "front" ? [front, left, -1] : [back, right, 1];
    const spots = BODIES[sex][side].at;
    const list = (Object.entries(FROM[side]) as [Muscle, number][])
      .filter(([m]) => muscles.has(m))
      .map(([muscle, shift]) => {
        const [x, y] = spots[muscle]!;
        return { muscle, wish: (y + shift) * k, spot: { x: middle + x * k, y: y * k } };
      })
      .sort((a, b) => a.wish - b.wish);
    const ys = spread(list.map((l) => l.wish), room, room / 2, h - room / 2);
    return list.map(({ muscle, spot }, i) => {
      const y = ys[i]!;
      // Where it leaves the level, unless that is behind the number: then it is one straight line.
      const turn = spot.x + out * Math.abs(spot.y - y);
      const level = (turn - start) * out < 0 ? `H${turn.toFixed(1)}` : "";
      return { muscle, side, y, spot, path: `M${start} ${y.toFixed(1)}${level}L${spot.x.toFixed(1)} ${spot.y.toFixed(1)}` };
    });
  });
}
