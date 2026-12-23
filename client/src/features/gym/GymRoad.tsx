import { useLayoutEffect, useRef, useState } from "react";

type Point = [number, number];

const path = (p: Point[]) => (p.length > 1 ? "M" + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L") : "");

/** The day's road down through the stops on the page: white as far as the next one, where you stand. */
export function GymRoad() {
  const ref = useRef<SVGSVGElement>(null);
  const [drawn, setDrawn] = useState<{ h: number; w: number; all: string; done: string; here: Point | null } | null>(null);

  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const draw = () => {
      const at = host.getBoundingClientRect();
      if (!at.width) return;
      const nodes = [...host.querySelectorAll<Element>("[data-node]")];
      const points = nodes.map((n): Point => {
        const r = n.getBoundingClientRect();
        return [r.left + r.width / 2 - at.left, r.top + r.height / 2 - at.top];
      });
      if (points[0]) points.unshift([points[0][0], -14]);
      const i = nodes.findIndex((n) => n.getAttribute("data-node") === "here");
      const next = {
        w: at.width,
        h: at.height,
        all: path(points),
        done: i < 0 ? "" : path(points.slice(0, i + 2)),
        here: points[i + 1] && i >= 0 ? points[i + 1]! : null,
      };
      setDrawn((was) => (was && JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    draw();
    void document.fonts?.ready.then(draw);
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(draw);
    watch.observe(host);
    return () => watch.disconnect();
  });

  return (
    <>
      <svg ref={ref} aria-hidden="true" width={drawn?.w ?? 0} height={drawn?.h ?? 0} className="pointer-events-none absolute top-0 left-0 overflow-visible">
        {drawn && (
          <g fill="none">
            <path d={drawn.all} className="stroke-dim" />
            <path d={drawn.done} className="stroke-accent" strokeWidth="3" />
          </g>
        )}
      </svg>
      {drawn?.here && (
        <svg
          aria-hidden="true"
          width="27"
          height="27"
          className="pointer-events-none absolute -top-[13.5px] -left-[13.5px] z-[1] text-accent transition-transform duration-200 motion-reduce:transition-none"
          style={{ transform: `translate(${drawn.here[0]}px,${drawn.here[1]}px)` }}
        >
          <circle cx="13.5" cy="13.5" r="12.5" className="fill-bg" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="13.5" cy="13.5" r="6" fill="currentColor" />
        </svg>
      )}
    </>
  );
}
