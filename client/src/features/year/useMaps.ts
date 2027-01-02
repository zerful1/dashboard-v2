import { useLayoutEffect, useRef } from "react";
import { useSize, type Size } from "@/hooks/useSize";
import type { Zoom } from "@/layout/MapTabs";
import { useMotionSafe } from "@/lib/motion";
import { dotOf } from "./drawYear";
import { spot, type YearMap } from "./yearMap";

/** Room for the months down the left of the land. */
export const GUTTER = 38;
/** The rows of the closer survey. */
const ROW = { phone: 56, desk: 62 };
const NOWHERE: Size = { w: 0, h: 0 };

/** Coming closer: both sheets stretch about the week that was touched, `y` px down the weeks. `k` is the whole year's height over theirs. */
function stretch(n: HTMLElement, f: HTMLElement, s: HTMLElement, closer: boolean, k: number, y: number) {
  const fy = y * k;
  const move = y - n.scrollTop - fy;
  const how = { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" };
  const [nearAt, farAt] = [`0 ${y}px`, `0 ${fy}px`];
  const small = { transformOrigin: nearAt, transform: `translateY(${-move}px) scaleY(${k})`, opacity: 0 };
  const large = { transformOrigin: farAt, transform: `translateY(${move}px) scaleY(${1 / k})`, opacity: 0 };
  const nearHere = { transformOrigin: nearAt, transform: "none", opacity: 1 };
  const farHere = { transformOrigin: farAt, transform: "none", opacity: 1 };
  s.animate(closer ? [small, nearHere] : [nearHere, small], how);
  f.animate((closer ? [farHere, large] : [large, farHere]).map((o) => ({ ...o, visibility: "visible" })), how);
  if (!closer) n.animate([{ visibility: "visible" }, { visibility: "visible" }], how);
}

/** The two maps, of the whole year and of its weeks: their sizes, where the weeks are scrolled to, and which has the keys. */
export function useMaps(map: YearMap, picked: string, { wide, zoom, up }: {
  wide: boolean;
  zoom: Zoom;
  /** A flight is over the land. */
  up: boolean;
}) {
  const safe = useMotionSafe();
  const root = useRef<HTMLDivElement>(null);

  const [land, landSize] = useSize<HTMLDivElement>(NOWHERE);
  const [far, farSize] = useSize<HTMLDivElement>(NOWHERE);
  const near = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const row = wide ? ROW.desk : ROW.phone;
  const size = {
    farW: farSize.w - GUTTER - (wide ? 4 : 12),
    farH: farSize.h,
    nearW: landSize.w - GUTTER - 12,
    nearH: row * map.weeks,
    row,
  };
  const at = spot(map, picked);

  /** On a desktop, the part of the year the weeks beside it show. */
  const showFrame = () => {
    if (!frame.current || !near.current || !size.nearH) return;
    const k = size.farH / size.nearH;
    frame.current.style.transform = `translateY(${near.current.scrollTop * k}px)`;
    frame.current.style.height = `${Math.min(size.nearH, near.current.clientHeight) * k}px`;
  };
  const ready = landSize.w > 0;
  const placed = useRef(false);
  const followed = useRef(true);
  useLayoutEffect(() => {
    const el = near.current;
    if (!ready || !el) return;
    const top = at.row * size.row;
    const seen = top >= el.scrollTop - 1 && top + size.row <= el.scrollTop + el.clientHeight + 1;
    // Not after a tap on the weeks themselves: the row is under the finger.
    if (!placed.current || (!seen && followed.current)) {
      const to = top + size.row / 2 - el.clientHeight / 2;
      if (placed.current && safe && wide && !up) el.scrollTo?.({ top: to, behavior: "smooth" });
      else el.scrollTop = to;
    }
    placed.current = true;
    followed.current = true;
    showFrame();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the day, the zoom or a size changes
  }, [ready, picked, zoom, landSize, farSize]);

  const was = useRef(zoom);
  useLayoutEffect(() => {
    if (was.current === zoom) return;
    was.current = zoom;
    const [n, f, s] = [near.current, far.current, sheet.current];
    if (wide || !n || !f || !s) return;
    const closer = zoom === "weeks";
    (closer ? n : f).focus({ preventScroll: true });
    if (!safe || !f.animate) return;
    stretch(n, f, s, closer, size.farH / size.nearH, (at.row + 0.5) * size.row);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each change of zoom
  }, [zoom]);

  const focused = useRef(false);
  useLayoutEffect(() => {
    if (!ready || focused.current) return;
    focused.current = true;
    (wide || zoom === "weeks" ? near : far).current?.focus({ preventScroll: true });
  }, [ready, wide, zoom, far]);

  // Back from a flight, the keys are the map's again.
  const wasUp = useRef(up);
  useLayoutEffect(() => {
    if (wasUp.current && !up) (wide || zoom === "weeks" ? near : far).current?.focus({ preventScroll: true });
    wasUp.current = up;
  }, [up, wide, zoom, far]);

  /** Where the land lies now, for a flight to lift off from it and settle on it. */
  const lie = () => {
    const from = root.current!.parentElement!.getBoundingClientRect();
    const close = wide || zoom === "weeks";
    const [el, w, h] = close ? [sheet.current!, size.nearW, size.nearH] : [far.current!, size.farW, size.farH];
    const { left, top } = el.getBoundingClientRect();
    return { x: left - from.left + GUTTER, y: top - from.top, w, h, dot: dotOf(close, h / map.weeks) };
  };

  return { root, land, far, near, sheet, frame, panel, size, at, showFrame, followed, lie };
}

export type Maps = ReturnType<typeof useMaps>;
