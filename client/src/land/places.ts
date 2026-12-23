import { NAV_ITEMS } from "@/layout/navItems";

/** Where each page stands on the map: three across and three down, reading in the trail's order. */
const SPOTS = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2]] as const;
/** On a desktop the pages are stretches of one country, far enough apart to look different. */
const DESK = [[0, 1500], [700, 700], [1400, 200], [200, 900], [900, 1700], [1300, 1100], [400, 300]] as const;
export const DESK_WORLD = { w: 3024, h: 2970 };
const DESK_BOXES: readonly Box[] = DESK.map(([x, y]) => ({ x, y, world: DESK_WORLD }));
/** Where the pages outside the app stand. */
export const GATE_BOX: Box = { x: 1200, y: 480, world: DESK_WORLD };

/** Open country between two pages, so the land slides past between them. */
export const GAP_X = 250;
export const GAP_Y = 210;

/** The page's place in the trail; an address with no place (a 404) stands where Home does. */
export const placeIndex = (pathname: string): number => {
  const i = NAV_ITEMS.findIndex((n) => n.to === pathname);
  return i < 0 ? 0 : i;
};
export const hasPlace = (pathname: string): boolean => NAV_ITEMS.some((n) => n.to === pathname);

export interface Box {
  x: number;
  y: number;
  /** The whole country, for turning a point into a weekday and a week. */
  world: { w: number; h: number };
}

export function boxOf(index: number, view: { w: number; h: number; wide: boolean }): Box {
  if (view.wide) return DESK_BOXES[index]!;
  const px = view.w + GAP_X;
  const py = view.h + GAP_Y;
  const [c, r] = SPOTS[index]!;
  return { x: c * px + GAP_X / 2, y: r * py + GAP_Y / 2, world: { w: 3 * px, h: 3 * py } };
}

/** The way from one page to another, never more than one step, so the two pieces of land always meet. */
export function stepBetween(from: number, to: number): [number, number] {
  const a = SPOTS[from]!;
  const b = SPOTS[to]!;
  return [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
}
