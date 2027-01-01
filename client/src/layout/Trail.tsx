import type { MouseEvent } from "react";
import { NavLink } from "react-router-dom";
import { cn } from "@/lib/cn";
import { NAV_ITEMS } from "./navItems";
import { Lens, MapIcon } from "./TrailParts";

/** Drawn on a strip 390 wide, the design's own; everything is placed as a share of it. */
const WIDTH = 390;
/** The last name keeps clear of the corners round the map's button, and under 367 px the names shrink to go on doing so. */
const STOPS = [32, 77, 122, 167, 212, 257, 302];
const CORNER = 364;
/** The road climbs and falls by turns, which gives each name its own side. */
const isUp = (i: number) => i % 2 === 0;
const roadY = (i: number) => (isUp(i) ? 35 : 29);
const share = (x: number) => `${(x / WIDTH) * 100}%`;

const ROAD = (() => {
  const p: string[] = ["M0 35"];
  STOPS.forEach((x, i) => {
    if (i) {
      const mid = (STOPS[i - 1]! + x) / 2;
      p.push(`L${mid - 3} ${roadY(i - 1)}`, `L${mid + 3} ${roadY(i)}`);
    }
    p.push(`L${x} ${roadY(i)}`);
  });
  return [...p, `L${CORNER - 17} 32`].join("");
})();

/** The phone's menu: all seven pages on one road, and the corner that shows the whole map. */
export function Trail({ mapOpen, onMap, onGo, at }: { mapOpen: boolean; onMap: () => void; onGo: (e: MouseEvent, to: string) => void; at: string | null }) {
  const up = isUp(NAV_ITEMS.findIndex((n) => n.to === at));
  return (
    // Its places are in px, so its spacing is too: sizes that grow with large text would run the names together.
    <nav aria-label="Pages" className="relative z-20 shrink-0 border-t border-raised bg-bg pb-[env(safe-area-inset-bottom)] [--spacing:4px] lg:hidden">
      <div className="relative h-[63px]">
        <svg aria-hidden="true" viewBox={`0 0 ${WIDTH} 63`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <path d={ROAD} fill="none" className="stroke-dim" strokeDasharray="7 4" vectorEffect="non-scaling-stroke" />
        </svg>
        {NAV_ITEMS.map(({ to, label }, i) => {
          const x = STOPS[i]!;
          const left = i ? (STOPS[i - 1]! + x) / 2 : 0;
          const right = ((STOPS[i + 1] ?? CORNER) + x) / 2;
          return (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              onClick={(e) => onGo(e, to)}
              data-going={to === at || undefined}
              className="group absolute inset-y-0 text-muted data-going:text-text outline-offset-[-3px]"
              style={{ left: share(left), width: share(right - left) }}
            >
              <span
                data-part="dot"
                aria-hidden="true"
                className="absolute h-[7.5px] w-[7.5px] -translate-1/2 rounded-full border-[1.2px] border-muted bg-bg transition-colors group-data-going:border-accent group-data-going:bg-accent"
                style={{ left: `${((x - left) / (right - left)) * 100}%`, top: roadY(i) }}
              />
              <span
                data-label={to}
                className={cn("place absolute -translate-x-1/2 px-0.5 py-2 text-[min(11px,3vw)] leading-3 font-bold tracking-[0.05em] whitespace-nowrap uppercase transition-colors", isUp(i) ? "top-0" : "bottom-0")}
                style={{ left: `${((x - left) / (right - left)) * 100}%` }}
              >
                {label}
              </span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={onMap}
          aria-label={mapOpen ? "Close the map" : "Whole map"}
          aria-expanded={mapOpen}
          className={cn("absolute inset-y-0 right-0 grid place-items-center outline-offset-[-3px]", mapOpen ? "text-text" : "text-muted")}
          style={{ left: share((STOPS[6]! + CORNER) / 2) }}
        >
          <MapIcon />
        </button>
      </div>
      {mapOpen ? (
        <Lens at="[data-corner]" top={12} bottom={50} pad={8} />
      ) : (
at !== null && <Lens at={`[data-label="${at}"]`} top={up ? 3 : 21} bottom={up ? 41 : 59} pad={4} />
      )}
    </nav>
  );
}
