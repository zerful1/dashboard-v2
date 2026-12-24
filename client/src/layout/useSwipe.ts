import { useEffect, type RefObject } from "react";
import { anySheetOpen } from "@/lib/openSheets";
import { useMotionSafe } from "@/lib/motion";
import { hold } from "./glide";
import { NAV_ITEMS } from "./navItems";

/** The outer strip belongs to the iPhone's own Back swipe. */
const EDGE = 24;
/** How far, or how fast in px per ms, a finger has to go to change page. */
const FAR = 64;
const FAST = 0.45;
/** The finger's speed is taken over its last moments, not the whole swipe. */
const LATELY_MS = 40;

/** Where a finger let go of the strip of pages, and how fast it was going. */
export interface LetGo {
  dx: number;
  speed: number;
}

/** Things that use a sideways finger themselves. */
function takesSwipe(target: EventTarget | null, within: HTMLElement): boolean {
  let el = target instanceof Element ? target : null;
  // In a box being typed in, a sideways finger moves the cursor. One not in use is only part of the page.
  if (el?.closest("input:focus, select:focus, textarea:focus, [data-noswipe]")) return true;
  for (; el && el !== within; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/** On a phone the pages stand side by side on a strip, and the strip follows a sideways finger. */
export function useSwipe({ area, strip, letGo, index, go, settle, reach, enabled }: {
  area: RefObject<HTMLElement | null>;
  strip: RefObject<HTMLElement | null>;
  /** Filled in as a swipe changes page, for the glide that follows. */
  letGo: RefObject<LetGo>;
  index: number;
  go: (index: number) => void;
  /** Brings the strip to rest on the page already open. */
  settle: (dx: number, speed: number) => void;
  /** Asks for the open page's neighbours, when the strip is caught before they are out. */
  reach: () => void;
  enabled: boolean;
}): void {
  const safe = useMotionSafe();
  useEffect(() => {
    const el = area.current;
    if (!el || !enabled) return;
    let from: { x: number; y: number } | null = null;
    let sideways = false;
    /** How far along the strip already was when the finger caught it. */
    let caught = 0;
    let recent: { x: number; t: number }[] = [];

    /** Past the first or last page the strip gives a little and no more. */
    const travel = (dx: number) => caught + (NAV_ITEMS[index + (dx < 0 ? 1 : -1)] ? dx : dx * 0.2);
    const start = (e: TouchEvent) => {
      const t = e.touches[0]!;
      sideways = false;
      from = null;
      if (e.touches.length > 1 || anySheetOpen() || t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return;
      if (takesSwipe(e.target, el)) return;
      from = { x: t.clientX, y: t.clientY };
      recent = [{ x: t.clientX, t: e.timeStamp }];
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const t = e.touches[0]!;
      const dx = t.clientX - from.x;
      const dy = t.clientY - from.y;
      if (!sideways) {
        if (e.touches.length > 1 || (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx))) from = null;
        else if (Math.abs(dx) > 12 && Math.abs(dx) > 1.4 * Math.abs(dy)) {
          sideways = true;
          caught = hold(strip.current);
          if (caught) reach();
        }
      }
      if (!from || !sideways) return;
      recent.push({ x: t.clientX, t: e.timeStamp });
      while (recent.length > 2 && e.timeStamp - recent[1]!.t > LATELY_MS) recent.shift();
      if (safe && strip.current) strip.current.style.transform = `translateX(${travel(dx)}px)`;
    };
    const end = (e: TouchEvent) => {
      if (!from || !sideways) return;
      const x = e.changedTouches[0]!.clientX;
      const dx = x - from.x;
      const speed = (x - recent[0]!.x) / Math.max(1, e.timeStamp - recent[0]!.t);
      const next = index + (dx < 0 ? 1 : -1);
      from = null;
      if (NAV_ITEMS[next] && (Math.abs(dx) > FAR || (Math.abs(speed) > FAST && speed * dx > 0))) {
        if (safe) letGo.current = { dx: travel(dx), speed };
        go(next);
      } else if (safe) settle(travel(dx), speed);
    };
    const cancel = () => {
      if (from && sideways && safe) settle(caught, 0);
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
  }, [area, strip, letGo, index, go, settle, reach, enabled, safe]);
}
