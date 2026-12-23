import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useMotionSafe } from "@/lib/motion";
import type { Viewport } from "@/hooks/useViewport";
import { useLand } from "./LandProvider";
import { drawPhoneLand } from "./draw";
import { GAP_X, GAP_Y, boxOf, stepBetween } from "./places";

export const SLIDE = { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" } as const;

/** The land behind the open page. On a page change the old piece and the new one slide past together, like one map. */
export function PhoneLand({ index, view, host }: { index: number; view: Viewport; host: RefObject<HTMLDivElement | null> }) {
  const land = useLand();
  const safe = useMotionSafe();
  const box = useMemo(() => boxOf(index, { ...view, wide: false }), [index, view]);
  const shown = useRef<{ index: number; canvas: HTMLCanvasElement } | null>(null);

  useLayoutEffect(() => {
    const el = host.current;
    if (!el || !land) return;
    const canvas = drawPhoneLand(land, box, view);
    if (!canvas) return;
    const was = shown.current;
    shown.current = { index, canvas };
    // A swipe may have carried the land part of the way already: carry on from there.
    // Read from the style useSwipe wrote: asking for the computed one lays the whole new page out first, the slowest part of a page change.
    const dragged = Number(/translateX\((-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? 0);
    el.style.transform = "";
    el.append(canvas);
    if (!was) {
      if (safe) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 200);
      return;
    }
    const [sx, sy] = stepBetween(was.index, index);
    const dx = sx * (view.w + GAP_X);
    const dy = sy * (view.h + GAP_Y);
    if (!safe || (!dx && !dy)) {
      was.canvas.remove();
      return;
    }
    canvas.animate([{ transform: `translate(${dx + dragged}px,${dy}px)` }, { transform: "none" }], SLIDE);
    const out = was.canvas.animate([{ transform: `translate(${dragged}px,0)` }, { transform: `translate(${-dx}px,${-dy}px)` }], {
      ...SLIDE,
      fill: "forwards",
    });
    const gone = () => was.canvas.remove();
    out.onfinish = gone;
    out.oncancel = gone;
  }, [land, box, view, index, safe, host]);

  // The frame clips what is wider than the screen, or an iPhone would pan the page sideways.
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div ref={host} className="absolute inset-0" />
    </div>
  );
}
