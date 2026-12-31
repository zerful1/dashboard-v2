import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useMotionSafe } from "@/lib/motion";
import { plainKey } from "@/lib/plainKey";
import { NAV_ITEMS } from "./navItems";

/** No scrolling for this long, and no finger down: the strip has come to rest. */
const REST_MS = 90;
const GLIDE = { duration: 320, easing: "cubic-bezier(.32,.72,0,1)" } as const;

/**
 * The phone's strip of pages. The browser scrolls and snaps it, so a swipe stays smooth while the page is busy; moved from
 * a touch handler, it waited for every drawing and stuttered. This only listens for where it goes, and moves it for a tap.
 */
export function useStrip({ strip, index, going, width, on, pass, stop, rested }: {
  strip: RefObject<HTMLElement | null>;
  index: number;
  /** The page asked for last: a page passed on the way there must not pull the strip back. */
  going: number;
  /** One page's width. */
  width: number;
  on: boolean;
  /** A swipe is over the middle of another page. */
  pass: (index: number) => void;
  /** A swipe has come to rest on a page. */
  stop: (index: number) => void;
  /** Whatever moved the strip, it is still now. */
  rested: () => void;
}): void {
  const safe = useMotionSafe();
  /** The page the strip stands on, or is over. */
  const over = useRef(index);
  /** True from a touch until the strip rests. Turning the phone scrolls the strip too, and so does a tap; neither is a swipe. */
  const byHand = useRef(false);

  // A tap, a link or Back: the strip goes there at once, and the two pages slide as if they stood side by side.
  useLayoutEffect(() => {
    const el = strip.current;
    if (!on || !el) {
      over.current = index;
      return;
    }
    if (index !== going) return;
    const from = over.current;
    if (from === index) {
      // Swiped here already; otherwise the first page, or a new width.
      if (Math.abs(el.scrollLeft - index * width) >= width / 2) el.scrollLeft = index * width;
      return;
    }
    over.current = index;
    byHand.current = false;
    el.scrollLeft = index * width;
    // The pages, not their places: a place that moves takes its snap point along, and the strip would follow it elsewhere.
    const [old, page] = [el.children[from]?.firstElementChild, el.children[index]?.firstElementChild];
    const ahead = Math.sign(index - from) * width;
    const aside = (index - from) * width - ahead;
    const slide = safe ? page?.animate?.([{ transform: `translateX(${ahead}px)` }, { transform: "none" }], GLIDE) : undefined;
    if (!slide) return rested();
    old?.animate([{ transform: `translateX(${aside + ahead}px)` }, { transform: `translateX(${aside}px)` }], GLIDE);
    slide.onfinish = rested;
  }, [strip, index, going, width, on, safe, rested]);

  const act = useRef({ pass, stop, rested });
  useLayoutEffect(() => {
    act.current = { pass, stop, rested };
  });
  const listen = useCallback(
    (el: HTMLElement) => {
      let timer = 0;
      let down = false;
      let moved = false;
      const settle = () => {
        window.clearTimeout(timer);
        if (byHand.current && !down) timer = window.setTimeout(rest, REST_MS);
      };
      const look = () => {
        const place = el.scrollLeft / width;
        const at = Math.min(NAV_ITEMS.length - 1, Math.max(0, Math.round(place)));
        if (at !== over.current) {
          over.current = at;
          act.current.pass(at);
        }
        return Math.abs(place - at) < 0.02;
      };
      const rest = () => {
        // Between two pages: it is still moving, and a busy phone is late to say so.
        if (moved && !look()) return settle();
        byHand.current = false;
        // A finger that only tapped or scrolled the page has opened nothing.
        if (!moved) return;
        moved = false;
        act.current.stop(over.current);
        act.current.rested();
      };
      const touch = (e: TouchEvent) => {
        down = e.touches.length > 0;
        if (down) byHand.current = true;
        settle();
      };
      const wheel = () => {
        byHand.current = true;
        settle();
      };
      const scroll = (e: Event) => {
        // A page's own scrolling is not the strip's.
        if (e.target !== el || !byHand.current) return;
        moved = true;
        look();
        settle();
      };
      // The browser would scroll it for a sideways arrow too, from a button in it or after a click on nothing, and a page came
      // up that wasn't the open one. What is typed in, or scrolls sideways itself, keeps its arrows.
      const key = (e: KeyboardEvent) => {
        const own = e.target instanceof Element ? e.target.closest("input, select, textarea, .overflow-x-auto") : null;
        if ((!own || own === el) && ["ArrowLeft", "ArrowRight"].includes(plainKey(e))) e.preventDefault();
      };
      const passive = { passive: true };
      document.addEventListener("keydown", key);
      el.addEventListener("touchstart", touch, passive);
      el.addEventListener("touchend", touch, passive);
      el.addEventListener("touchcancel", touch, passive);
      el.addEventListener("wheel", wheel, passive);
      el.addEventListener("scroll", scroll, passive);
      return () => {
        window.clearTimeout(timer);
        document.removeEventListener("keydown", key);
        el.removeEventListener("touchstart", touch);
        el.removeEventListener("touchend", touch);
        el.removeEventListener("touchcancel", touch);
        el.removeEventListener("wheel", wheel);
        el.removeEventListener("scroll", scroll);
      };
    },
    [width],
  );
  useEffect(() => (on && strip.current ? listen(strip.current) : undefined), [on, strip, listen]);
}
