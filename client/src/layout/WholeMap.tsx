import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { mondayOf, shiftISO } from "@dashboard/shared";
import { useLand } from "@/land/LandProvider";
import { boxOf } from "@/land/places";
import { drawWholeMap, planWholeMap } from "@/land/draw";
import { LAND_WEEKS } from "@/land/field";
import { sizeToFit } from "@/land/letters";
import { useMotionSafe } from "@/lib/motion";
import { useToday } from "@/hooks/useToday";
import { listDate } from "@/lib/dates";
import { useSize } from "@/hooks/useSize";
import { cn } from "@/lib/cn";
import { BETWEEN } from "./MapTabs";
import type { Viewport } from "@/hooks/useViewport";
import { NAV_ITEMS } from "./navItems";
import { usePageFigures } from "./usePageFigures";

/** The trail below and the tabs above stay in view, so the map keeps between them. */
const AROUND = 64 + 44;

/** All seven pages at once, each with what it has to say. It opens by pulling back from the page you are on. */
export function WholeMap({ index, view, onClose }: { index: number; view: Viewport; onClose: () => void }) {
  const land = useLand();
  const safe = useMotionSafe();
  const navigate = useNavigate();
  const today = useToday();
  const figures = usePageFigures();
  const drawing = useRef<HTMLDivElement>(null);
  const [root, size] = useSize<HTMLElement>({ w: view.w, h: view.h - AROUND });
  const boxes = useMemo(() => NAV_ITEMS.map((_, i) => boxOf(i, { ...view, wide: false })), [view]);
  const plan = useMemo(() => planWholeMap(boxes[0]!.world, size), [boxes, size]);

  useLayoutEffect(() => {
    if (!land || !drawing.current) return;
    const first = shiftISO(mondayOf(today), -7 * (LAND_WEEKS - 1));
    const canvas = drawWholeMap(land, boxes, size, plan, (week) => listDate(shiftISO(first, week * 7), today));
    if (canvas) drawing.current.replaceChildren(canvas);
  }, [land, boxes, size, plan, today]);

  /** The map as seen from inside one page: that page's box fills the screen. */
  const inside = useCallback(
    (i: number) => {
      const b = boxes[i]!;
      const s = 1 / plan.s;
      // Held sideways, the map stands clear of the camera and so not at the screen's edge.
      return `translate(${-(plan.x * s + b.x) - (root.current?.offsetLeft ?? 0)}px,${-(plan.y * s + b.y)}px) scale(${s})`;
    },
    [boxes, plan, root],
  );

  const opened = useRef(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || opened.current) return;
    opened.current = true;
    el.querySelector<HTMLElement>("[aria-current=page]")?.focus({ preventScroll: true });
    if (safe) el.animate?.([{ transform: inside(index), opacity: 0 }, { opacity: 1, offset: 0.5 }, { transform: "none", opacity: 1 }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
  }, [inside, index, root, safe]);

  const go = (i: number) => {
    if (i !== index) void navigate(NAV_ITEMS[i]!.to);
    const el = root.current;
    if (!safe || !el?.animate) return onClose();
    const a = el.animate([{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.4 }, { transform: inside(i), opacity: 0 }], {
      duration: 240,
      easing: "cubic-bezier(.4,0,.6,1)",
      fill: "forwards",
    });
    a.onfinish = onClose;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <section ref={root} aria-label="Whole map" className={cn("land-words z-10 origin-top-left overflow-clip bg-bg lg:hidden", BETWEEN, "sideways:right-[env(safe-area-inset-right)] sideways:left-[env(safe-area-inset-left)]")}>
      <div ref={drawing} aria-hidden="true" />
      {NAV_ITEMS.map(({ to, label }, i) => {
        const b = boxes[i]!;
        const f = figures[to];
        const type = Math.min(sizeToFit(label, view.w - 40, 0.06), 104) * plan.s;
        return (
          <button
            key={to}
            type="button"
            aria-current={i === index ? "page" : undefined}
            onClick={() => go(i)}
            className="absolute text-left"
            style={{ left: plan.x + b.x * plan.s - 8, top: plan.y + b.y * plan.s - 8, width: view.w * plan.s + 24, height: view.h * plan.s + 12 }}
          >
            <span className="place absolute left-3 leading-none font-black tracking-[0.06em] whitespace-nowrap uppercase" style={{ top: 8 + 92 * plan.s - type * 0.88, fontSize: type }}>
              {label}
            </span>
            {f && (
              // Up to the next page's, or a day's name runs over the figure beside it.
              <span className="absolute left-3 [overflow-wrap:anywhere]" style={{ top: 22 + 92 * plan.s, width: (boxes[1]!.x - boxes[0]!.x) * plan.s - 24 }}>
                <span className={cn("figure block tracking-normal", /^\d/.test(f.value) ? "text-[30px] whitespace-nowrap" : "line-clamp-2 text-[min(1.5rem,6.4vw)] leading-[1.15]")}>{f.value}</span>
                <span className="mt-1 line-clamp-2 text-[min(0.875rem,4.2vw)] leading-tight text-muted">{f.word}</span>
              </span>
            )}
          </button>
        );
      })}
    </section>
  );
}
