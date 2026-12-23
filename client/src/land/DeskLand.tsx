import { useEffect, useMemo, useRef } from "react";
import type { Viewport } from "@/hooks/useViewport";
import { useLand } from "./LandProvider";
import { drawDeskLand, type Solid } from "./draw";
import { boxOf } from "./places";

/** Drawn only once a change has settled, so logging never waits for it. */
const SETTLE_MS = 380;
/** A long list needs no land beside its thousandth row. */
const TALLEST = 4000;

/** Whole boxes, whatever is inside them; `data-solid` marks a row whose gaps should stay empty too. */
const WHOLE = "[data-solid], svg:not([data-road]), canvas:not([data-land]), input, select, textarea, img, video";

/** Everything there is to read on the page, in the page's own coordinates. */
function solidsIn(page: HTMLElement): Solid[] {
  const at = page.getBoundingClientRect();
  const out: Solid[] = [];
  const add = (r: DOMRect, trim = 0) => {
    if (r.width < 2 || r.height < 2 || r.top - at.top > TALLEST) return;
    out.push([r.left - at.left, r.top - at.top + r.height * trim, r.right - at.left, r.bottom - at.top - r.height * trim]);
  };
  page.querySelectorAll(WHOLE).forEach((e) => add(e.getBoundingClientRect()));
  const texts = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    const node = texts.currentNode as Text;
    if (!node.data.trim() || node.parentElement?.closest("[data-solid], .sr-only, svg")) continue;
    range.selectNodeContents(node);
    // A big figure's line box is far taller than its digits.
    for (const r of range.getClientRects()) add(r, r.height > 40 ? 0.2 : 0);
  }
  return out;
}

/** The survey on the empty ground of a desktop page. It redraws when the page's words move. */
export function DeskLand({ index, view }: { index: number; view: Viewport }) {
  const land = useLand();
  const box = useMemo(() => boxOf(index, { ...view, wide: true }), [index, view]);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    const page = el?.parentElement;
    if (!el || !page || !land) return;
    let drawn = "";
    let timer = 0;
    const draw = () => {
      const size = { w: page.offsetWidth, h: Math.min(page.offsetHeight, TALLEST) };
      if (!size.w || !size.h) return;
      const solids = solidsIn(page);
      const key = [size.w, size.h, ...solids.flat().map(Math.round)].join();
      if (key === drawn) return;
      drawn = key;
      const canvas = drawDeskLand(land, box, size, solids);
      if (!canvas) return;
      canvas.dataset.land = "";
      canvas.style.position = "absolute";
      el.replaceChildren(canvas);
    };
    const settle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, SETTLE_MS);
    };
    draw();
    const moved = new ResizeObserver(settle);
    moved.observe(page);
    const changed = new MutationObserver((list) => {
      if (list.some((m) => !el.contains(m.target))) settle();
    });
    changed.observe(page, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "open"] });
    void document.fonts?.ready.then(settle);
    return () => {
      window.clearTimeout(timer);
      moved.disconnect();
      changed.disconnect();
    };
  }, [land, box]);

  return <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-clip" />;
}
