import { useEffect, type RefObject } from "react";
import { anySheetOpen } from "@/lib/openSheets";
import { useMotionSafe } from "@/lib/motion";
import { NAV_ITEMS } from "./navItems";

/** The outer strip belongs to the iPhone's own Back swipe. */
const EDGE = 24;
/** How far, or how fast in px per ms, a finger has to go to change page. */
const FAR = 64;
const FAST = 0.45;

/** Things that use a sideways finger themselves. */
function takesSwipe(target: EventTarget | null, within: HTMLElement): boolean {
  let el = target instanceof Element ? target : null;
  if (el?.closest("input, select, textarea, [data-noswipe], .recharts-wrapper")) return true;
  for (; el && el !== within; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/** On a phone, a sideways swipe goes to the page before or after on the trail. The page and the land follow the finger. */
export function useSwipe({ main, page, land, index, go, enabled }: {
  main: RefObject<HTMLElement | null>;
  page: RefObject<HTMLElement | null>;
  land: RefObject<HTMLElement | null>;
  index: number;
  go: (index: number) => void;
  enabled: boolean;
}): void {
  const safe = useMotionSafe();
  useEffect(() => {
    const el = main.current;
    if (!el || !enabled) return;
    let from: { x: number; y: number; t: number } | null = null;
    let sideways = false;

    const shift = (dx: number) => {
      if (page.current) page.current.style.transform = dx ? `translateX(${dx}px)` : "";
      if (land.current) land.current.style.transform = dx ? `translateX(${dx}px)` : "";
    };
    const settle = (dx: number) => {
      shift(0);
      if (!dx || !safe) return;
      for (const e of [page.current, land.current]) {
        e?.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    };
    const start = (e: TouchEvent) => {
      const t = e.touches[0]!;
      sideways = false;
      from = null;
      if (e.touches.length > 1 || anySheetOpen() || t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return;
      if (takesSwipe(e.target, el)) return;
      from = { x: t.clientX, y: t.clientY, t: e.timeStamp };
    };
    /** Past the first or last page the map gives a little and no more. */
    const travel = (dx: number) => (NAV_ITEMS[index + (dx < 0 ? 1 : -1)] ? dx : dx * 0.2);
    const move = (e: TouchEvent) => {
      if (!from) return;
      const t = e.touches[0]!;
      const dx = t.clientX - from.x;
      const dy = t.clientY - from.y;
      if (!sideways) {
        if (e.touches.length > 1 || (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx))) from = null;
        else if (Math.abs(dx) > 12 && Math.abs(dx) > 1.4 * Math.abs(dy)) sideways = true;
      }
      if (from && sideways && safe) shift(travel(dx));
    };
    const end = (e: TouchEvent) => {
      if (!from || !sideways) return;
      const dx = e.changedTouches[0]!.clientX - from.x;
      const speed = dx / Math.max(1, e.timeStamp - from.t);
      const next = index + (dx < 0 ? 1 : -1);
      from = null;
      if (NAV_ITEMS[next] && (Math.abs(dx) > FAR || Math.abs(speed) > FAST)) {
        // The land keeps where the finger left it; PhoneLand carries on from there.
        if (page.current) page.current.style.transform = "";
        go(next);
      } else settle(safe ? travel(dx) : 0);
    };
    const cancel = () => {
      if (from && sideways) shift(0);
      from = null;
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: true });
    el.addEventListener("touchend", end, { passive: true });
    el.addEventListener("touchcancel", cancel, { passive: true });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", cancel);
    };
  }, [main, page, land, index, go, enabled, safe]);
}
