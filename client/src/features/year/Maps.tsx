import { useLayoutEffect, useRef } from "react";
import type { Zoom } from "@/layout/MapTabs";
import { CORNERS } from "@/layout/TrailParts";
import { cn } from "@/lib/cn";
import { monthShort } from "@/lib/dates";
import { drawYear } from "./drawYear";
import type { Reading } from "./useReading";
import { GUTTER, type Maps } from "./useMaps";
import { monthLabels, type YearMap } from "./yearMap";

/** Four corners round a day. */
function Corners({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return CORNERS.map((c, i) => (
    <span
      key={c}
      className={cn("pointer-events-none absolute top-0 left-0 h-2 w-2 border-accent transition-transform duration-[140ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none", c)}
      style={{ transform: `translate(${i % 2 ? x + w / 2 - 8 : x - w / 2}px,${i > 1 ? y + h / 2 - 8 : y - h / 2}px)` }}
    />
  ));
}

/** The land at one size: drawn again only when it or its size changes, never as a day is picked. */
function Land({ map, w, h, near }: { map: YearMap; w: number; h: number; near: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!host.current || w <= 0 || h <= 0) return;
    const canvas = drawYear(map, w, h, near);
    if (canvas) host.current.replaceChildren(canvas);
  }, [map, w, h, near]);
  return (
    <div aria-hidden="true" className="pointer-events-none">
      <div ref={host} className="absolute top-0" style={{ left: GUTTER }} />
      {monthLabels(map, h).map((m) => (
        <span key={m.date} className={cn("absolute left-2.5 -translate-y-1/2 text-[13px] leading-none text-muted", !near && "lg:left-0")} style={{ top: m.at }}>
          {monthShort(m.date)}
        </span>
      ))}
    </div>
  );
}

interface Props {
  map: YearMap;
  maps: Maps;
  reading: Reading;
  wide: boolean;
  zoom: Zoom;
}

/** The whole year: over the weeks on a phone, beside them on a desktop. */
export function FarMap({ map, maps: { far, frame, size, at }, reading: { onKeys, drag }, wide, zoom }: Props) {
  const cell = size.farH / map.weeks;
  const [x, y] = [GUTTER + ((at.col + 0.5) * size.farW) / 7, (at.row + 0.5) * cell];
  const cross = "pointer-events-none absolute top-0 left-0 border-accent opacity-35 lg:hidden";
  return (
    <div
      ref={far}
      tabIndex={0}
      role="application"
      aria-label="The whole year. Arrow keys move by a day or a week."
      inert={!wide && zoom !== "year"}
      onKeyDown={onKeys}
      {...drag}
      className={cn("absolute cursor-crosshair touch-none overflow-hidden outline-offset-[-3px]", wide ? "inset-0" : "inset-x-0 top-6 bottom-0", !wide && zoom !== "year" && "invisible")}
    >
      {/* Under the land, or they cross out a record's name. So is the frame round the weeks shown beside it. */}
      <span className={cn(cross, "h-full border-l")} style={{ transform: `translateX(${x}px)` }} />
      <span className={cn(cross, "w-full border-t")} style={{ transform: `translateY(${y}px)` }} />
      {!wide && <Corners x={x} y={Math.min(size.farH - 13, Math.max(13, y))} w={26} h={26} />}
      {wide && <div ref={frame} className="pointer-events-none absolute top-0 border border-accent" style={{ left: GUTTER - 2, right: 1 }} />}
      <Land map={map} w={size.farW} h={size.farH} near={false} />
    </div>
  );
}

/** The closer survey: the same land a few weeks at a time, scrolled up and down. */
export function WeeksMap({ map, maps: { near, sheet, size, at, showFrame }, reading: { onKeys, onSheetClick, mark, hover }, wide, zoom }: Props) {
  return (
    <div
      ref={near}
      tabIndex={0}
      role="application"
      aria-label="Weeks. Arrow keys move by a day or a week."
      inert={!wide && zoom === "year"}
      onKeyDown={onKeys}
      onScroll={showFrame}
      className={cn("absolute inset-x-0 top-6 bottom-0 touch-pan-y touch-pinch-zoom overflow-x-hidden overflow-y-auto overscroll-contain outline-offset-[-3px] [scrollbar-width:none]", !wide && zoom === "year" && "invisible")}
    >
      <div ref={sheet} className="relative cursor-pointer" style={{ height: size.nearH }} onClick={onSheetClick} {...hover}>
        <Land map={map} w={size.nearW} h={size.nearH} near />
        <span ref={mark} hidden aria-hidden="true" className="pointer-events-none absolute top-0 left-0 bg-accent/10" style={{ width: size.nearW / 7, height: size.row }} />
        <Corners x={GUTTER + ((at.col + 0.5) * size.nearW) / 7} y={(at.row + 0.5) * size.row - 9} w={size.nearW / 7 - 2} h={size.row - 18} />
      </div>
    </div>
  );
}
