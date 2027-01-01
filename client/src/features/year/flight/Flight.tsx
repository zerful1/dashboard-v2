import { useState } from "react";
import type { BodyWeightEntry } from "@dashboard/shared";
import { cn } from "@/lib/cn";
import type { YearMap } from "../yearMap";
import type { Lie } from "./camera";
import { FlightBar, HALO } from "./FlightBar";
import { weekOf } from "./ground";
import { overflight } from "./overflight";
import { useHands } from "./useHands";
import { PER_WEEK, useHelm } from "./useHelm";
import { useReadout } from "./useReadout";
import { useScene } from "./useScene";

/** The year's hills, flown over from the day the map was on up to today. Scroll or drag to fly by hand. */
export function Flight({ map: latest, weights, day, lie, landing, onDay, onLand, onGone, onFail }: {
  map: YearMap;
  weights: readonly BodyWeightEntry[];
  /** The day the map is on. */
  day: string;
  /** Where the flat map lies now, over the same ground as this. */
  lie: () => Lie;
  /** On its way back to the flat map. */
  landing: boolean;
  /** The day it was over as it left for the map. */
  onDay: (day: string) => void;
  /** Asks for the map back, where nothing else on the screen does. */
  onLand?: () => void;
  onGone: () => void;
  /** This device can't draw it. */
  onFail: () => void;
}) {
  // The land as it was on the way in: nothing moves under a flight.
  const [flight] = useState(() => overflight(latest, weights, day));
  const { ground, marks, start } = flight;
  const first = weekOf(ground.first);
  const weeks = weekOf(ground.last) - first;

  const helm = useHelm(first, start);
  const { scroller, flying } = helm;
  const readout = useReadout(flight, helm);
  const { host, names, shown } = useScene(flight, helm, { onFrame: readout.onFrame, lie, landing, onDay, onGone, onFail });
  const hands = useHands(helm, { first, weeks, there: readout.there, landing });

  return (
    <div inert={landing} className={cn("absolute inset-0 z-10 overflow-hidden bg-bg transition-opacity duration-200", !shown && "opacity-0")}>
      <p ref={readout.figure} aria-hidden="true" className="figure pointer-events-none absolute inset-x-0 top-0 origin-top text-center leading-[.74] font-[200] tracking-[-.045em] will-change-transform">
        <span className="transition-opacity duration-300" />
      </p>
      <div ref={host} aria-hidden="true" className="absolute inset-0" />
      <ul ref={names} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {marks.map((m) => (
          <li key={m.key} className="group invisible absolute top-0 left-0 origin-top-left">
            <p className={cn("absolute bottom-1.5 left-0 w-max max-w-44 -translate-x-1/2 group-data-under:top-(--drop) group-data-under:bottom-auto text-center text-[13px] leading-[1.15] font-semibold text-balance lg:max-w-64 lg:text-base", HALO, !m.figure && "text-muted")} style={{ marginLeft: "var(--aside)" }}>
              {m.figure && <b className="figure mb-1 block text-[28px] font-[400] forced-color-adjust-auto! lg:text-[40px]">{m.figure}</b>}
              {m.name}
            </p>
            {m.figure && <i className="absolute -top-[3px] -left-[3px] h-1.5 w-1.5 rounded-full bg-accent" />}
          </li>
        ))}
      </ul>
      <div
        ref={scroller}
        role="slider"
        tabIndex={0}
        aria-label="Your year as hills. Up and down arrows fly by a week, left and right look about."
        aria-orientation="vertical"
        aria-valuemin={ground.first}
        aria-valuemax={ground.last}
        aria-valuenow={ground.first}
        onScroll={hands.onScroll}
        onWheel={hands.onWheel}
        onKeyDown={hands.onKeys}
        {...hands.drag}
        className="absolute inset-0 cursor-grab touch-pan-y touch-pinch-zoom overflow-x-hidden overflow-y-scroll overscroll-none outline-offset-[-3px] select-none [scrollbar-width:none] active:cursor-grabbing"
      >
        <div style={{ height: `calc(100% + ${Math.round(weeks * PER_WEEK)}px)` }} />
      </div>
      <FlightBar readout={readout} flying={flying} landing={landing} onPress={hands.press} onLand={onLand} />
    </div>
  );
}
