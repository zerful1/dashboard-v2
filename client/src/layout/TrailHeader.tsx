import { NavLink } from "react-router-dom";
import { NAV_ITEMS } from "./navItems";
import { Lens, MapIcon, useTapped } from "./TrailParts";
import { usePageFigures } from "./usePageFigures";
import { cn } from "@/lib/cn";

const roadY = (i: number) => (i % 2 === 0 ? 48 : 44);
/** The road across seven equal columns, 100 to a column, run on past both ends of the window. */
const ROAD = (() => {
  const p = ["M-400 48"];
  NAV_ITEMS.forEach((_, i) => {
    if (i) p.push(`L${i * 100 - 1} ${roadY(i - 1)}`, `L${i * 100 + 1} ${roadY(i)}`);
    p.push(`L${i * 100 + 50} ${roadY(i)}`);
  });
  return [...p, "L1100 48"].join("");
})();

/** The website's header: the same road with room for what each page has to say, and the way into the year. */
export function TrailHeader({ at, mapOpen, onMap, onGo }: { at: string | null; mapOpen: boolean; onMap: () => void; onGo: () => void }) {
  const figures = usePageFigures();
  const [going, onTap] = useTapped(at);
  return (
    <nav aria-label="Pages" className="relative z-20 hidden shrink-0 overflow-x-clip border-b border-raised bg-bg lg:block">
      <div className="mx-auto max-w-[1680px] px-(--m)">
        <div className="relative grid h-[84px] grid-cols-7">
          <svg aria-hidden="true" viewBox="0 0 700 84" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            <path d={ROAD} fill="none" className="stroke-dim" strokeDasharray="9 6" vectorEffect="non-scaling-stroke" />
          </svg>
          {NAV_ITEMS.map(({ to, label }, i) => {
            const f = figures[to];
            return (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                onClick={(e) => {
                  onTap(e, to);
                  onGo();
                }}
                aria-label={label}
                // With the year open, you are on no page.
                className={cn("group relative grid grid-rows-[38px_1fr] justify-items-center text-muted outline-offset-[-4px]", !mapOpen && "aria-[current=page]:text-text")}
              >
                <span data-label={to} className="place self-end pb-[7px] text-xs leading-none font-[750] tracking-[0.05em] uppercase transition-colors group-hover:text-text xl:text-sm">
                  {label}
                </span>
                <span
                  data-part="dot"
                  aria-hidden="true"
                  className={cn(
                    "absolute left-1/2 h-2.5 w-2.5 -translate-1/2 rounded-full border-[1.4px] border-muted bg-bg transition-colors",
                    !mapOpen && "group-aria-[current=page]:border-accent group-aria-[current=page]:bg-accent",
                  )}
                  style={{ top: roadY(i) }}
                />
                <span data-label={to} className="figure pt-[19px] text-[15px] font-[450] tracking-normal whitespace-nowrap xl:text-[17px]">
                  {f ? (to === "/weight" ? `${f.value} kg` : to === "/gym" ? f.value : `${f.value} ${f.word.replace("kcal ", "")}`) : ""}
                </span>
              </NavLink>
            );
          })}
        </div>
      </div>
      <button
        type="button"
        onClick={onMap}
        aria-label={mapOpen ? "Close your year" : "Your year on the map"}
        aria-expanded={mapOpen}
        className={cn("absolute top-5 right-2 z-10 grid h-11 w-11 place-items-center transition-colors hover:text-text", mapOpen ? "text-text" : "text-muted")}
      >
        <MapIcon />
      </button>
      {mapOpen ? <Lens at="[data-corner]" top={20} bottom={64} pad={11} /> : going !== null && <Lens at={`[data-label="${going}"]`} top={12} bottom={70} pad={16} />}
    </nav>
  );
}
