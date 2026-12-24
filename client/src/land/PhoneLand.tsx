import { useLayoutEffect, useMemo, useRef } from "react";
import { useMotionSafe } from "@/lib/motion";
import type { Viewport } from "@/hooks/useViewport";
import { useLand } from "./LandProvider";
import { drawPhoneLand } from "./draw";
import { boxOf } from "./places";

/** The land behind one page. It belongs to the page, so the two move together under a finger. */
export function PhoneLand({ index, view }: { index: number; view: Viewport }) {
  const land = useLand();
  const safe = useMotionSafe();
  const box = useMemo(() => boxOf(index, { ...view, wide: false }), [index, view]);
  const host = useRef<HTMLDivElement>(null);

  // Taken away again while the page is put aside, so only the open page and its neighbours hold a drawing.
  useLayoutEffect(() => {
    if (!land) return;
    const canvas = drawPhoneLand(land, box, view);
    if (!canvas) return;
    host.current?.append(canvas);
    if (safe) canvas.animate?.([{ opacity: 0 }, { opacity: 1 }], 200);
    return () => canvas.remove();
  }, [land, box, view, safe]);

  // Clipped, since the drawing is wider than the screen and would lie over the page beside it.
  return <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden" />;
}
