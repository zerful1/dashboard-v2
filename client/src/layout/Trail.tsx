import { NavLink } from "react-router-dom";
import { cn } from "@/lib/cn";
import { NAV_ITEMS } from "./navItems";
import { Lens } from "./TrailParts";

/** Drawn on a strip 390 wide, the design's own; everything is placed as a share of it. */
const WIDTH = 390;
const STOPS = [34, 80, 126, 172, 218, 264, 310];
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
export function Trail({ mapOpen, onMap, onGo, at }: { mapOpen: boolean; onMap: () => void; onGo: () => void; at: string | null }) {
  const up = isUp(NAV_ITEMS.findIndex((n) => n.to === at));
  return (
    <nav aria-label="Pages" className="relative z-20 shrink-0 border-t border-raised bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden">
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
              onClick={onGo}
              className="group absolute inset-y-0 text-muted outline-offset-[-3px] aria-[current=page]:text-text"
              style={{ left: share(left), width: share(right - left) }}
            >
              <span
                data-part="dot"
                aria-hidden="true"
                className="absolute h-[7.5px] w-[7.5px] -translate-1/2 rounded-full border-[1.2px] border-muted bg-bg transition-colors group-aria-[current=page]:border-accent group-aria-[current=page]:bg-accent"
                style={{ left: `${((x - left) / (right - left)) * 100}%`, top: roadY(i) }}
              />
              <span
                data-label={to}
                className={cn("place absolute -translate-x-1/2 px-0.5 py-2 text-[11px] leading-3 font-bold tracking-[0.05em] whitespace-nowrap uppercase transition-colors", isUp(i) ? "top-0" : "bottom-0")}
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
          <svg data-corner width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M1 8V1h7M14 1h7v7M1 14v7h7M21 14v7h-7" />
          </svg>
        </button>
      </div>
      {mapOpen ? (
        <Lens at="[data-corner]" top={10} bottom={52} pad={10} />
      ) : (
at !== null && <Lens at={`[data-label="${at}"]`} top={up ? 3 : 21} bottom={up ? 41 : 59} pad={4} />
      )}
    </nav>
  );
}
