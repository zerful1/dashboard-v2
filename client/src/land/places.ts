import { NAV_ITEMS } from "@/layout/navItems";

/** Where each page stands on the map, reading in the trail's order: three across and three down, or four and two on a phone on its side. */
const UPRIGHT = { across: 3, down: 3, spots: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2]] } as const;
const SIDEWAYS = { across: 4, down: 2, spots: [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1]] } as const;
/** On a desktop the pages are stretches of one country, far enough apart to look different. */
const DESK = [[0, 1500], [700, 700], [1400, 200], [200, 900], [900, 1700], [1300, 1100], [400, 300]] as const;
export const DESK_WORLD = { w: 3024, h: 2970 };
const DESK_BOXES: readonly Box[] = DESK.map(([x, y]) => ({ x, y, world: DESK_WORLD }));
/** Where the pages outside the app stand. */
export const GATE_BOX: Box = { x: 1200, y: 480, world: DESK_WORLD };

/** Open country between two pages, seen on the whole map. */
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
  const { across, down, spots } = view.w > view.h ? SIDEWAYS : UPRIGHT;
  const [c, r] = spots[index]!;
  return { x: c * px + GAP_X / 2, y: r * py + GAP_Y / 2, world: { w: across * px, h: down * py } };
}
