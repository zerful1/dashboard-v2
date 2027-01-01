import { useLayoutEffect, useRef, useState } from "react";
import { gliding } from "@/hooks/useGlide";
import { svgPath, type Point } from "@/lib/svgPath";

interface Drawn {
  w: number;
  h: number;
  /** Walked so far, then still ahead. */
  done: string;
  ahead: string;
  fan: string;
}

const centre = (el: Element, at: DOMRect): Point => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2 - at.left, r.top + r.height / 2 - at.top];
};

/** Well above the top of the screen, whatever stands over the day: from any lower it began in mid-air, beside the page's name. */
const ABOVE = -600;

/** Down the page: along the margin, and across only in the open ground between two items. */
function downwards(nodes: HTMLElement[], at: DOMRect): Point[] {
  const out: Point[] = [];
  nodes.forEach((n, i) => {
    const p = centre(n, at);
    // It comes down the margin from above the page; a failure's cross stands under the date, so there it starts at the cross.
    if (!i && n.dataset.node !== "problem") out.push([p[0], ABOVE]);
    const [x] = out[out.length - 1] ?? p;
    if (i && Math.abs(x - p[0]) > 2) {
      const before = nodes[i - 1]!.closest("[data-item]")?.getBoundingClientRect();
      const mine = n.closest("[data-item]")!.getBoundingClientRect();
      if (before) out.push([x, before.bottom - at.top + 6]);
      if (p[1] > mine.top - at.top - 4) out.push([p[0], mine.top - at.top - 4]);
    }
    out.push(p);
  });
  return out;
}

/** Left to right across a desktop, on past both edges of the window. */
function across(nodes: HTMLElement[], at: DOMRect): Point[] {
  const p = nodes.map((n) => centre(n, at));
  if (!p.length) return [];
  const out: Point[] = [[-at.left - 20, p[0]![1]]];
  p.forEach(([x, y], i) => {
    if (i) {
      const y0 = p[i - 1]![1];
      out.push([x - 42 - Math.abs(y - y0), y0], [x - 42, y]);
    }
    out.push([x, y]);
  });
  return [...out, [document.documentElement.clientWidth - at.left + 20, p[p.length - 1]![1]]];
}

/** The day's road, drawn through the stops already on the page: heavy and white up to here, thin and grey after. */
export function HomeRoad({ wide }: { wide: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);

  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const draw = () => {
      // Drawn through blocks still sliding, it stayed where they had passed.
      const moving = gliding(host);
      if (moving.length) return void Promise.allSettled(moving.map((a) => a.finished)).then(draw);
      const at = host.getBoundingClientRect();
      if (!at.width) return;
      // A desktop's stops stand clear of their words, so there a failure's cross isn't one.
      const nodes = [...host.querySelectorAll<HTMLElement>(wide ? "[data-node]:not([data-node=problem])" : "[data-node]")];
      const points = (wide ? across : downwards)(nodes, at);
      const here = nodes.find((n) => n.dataset.node === "here");
      const h = here && centre(here, at);
      const cut = h ? points.findIndex((p) => p[0] === h[0] && p[1] === h[1]) : 0;
      const joint = host.querySelector("[data-fan]");
      const j = joint && centre(joint, at);
      const leaves = [...host.querySelectorAll("[data-leaf]")].map((l) => centre(l, at));
      const next: Drawn = {
        w: at.width,
        h: at.height,
        done: svgPath(points.slice(0, cut + 1)),
        ahead: svgPath(points.slice(cut)),
        fan: j ? leaves.map((l) => svgPath([j, [j[0] + 14, l[1]], l])).join("") : "",
      };
      setDrawn((was) => (was && JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    draw();
    void document.fonts?.ready.then(draw);
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(draw);
    watch.observe(host);
    host.querySelectorAll("[data-item]").forEach((e) => watch.observe(e));
    return () => watch.disconnect();
  });

  return (
    <svg ref={ref} data-road aria-hidden="true" width={drawn?.w ?? 0} height={drawn?.h ?? 0} className="pointer-events-none absolute top-0 left-0 overflow-visible">
      {drawn && (
        <g fill="none">
          <path d={drawn.ahead + drawn.fan} className="stroke-dim" strokeWidth="1.5" />
          <path d={drawn.done} className="stroke-accent" strokeWidth="2.5" />
        </g>
      )}
    </svg>
  );
}
