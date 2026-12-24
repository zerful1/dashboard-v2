import { useRef, useState, type PointerEvent } from "react";
import { halves, MUSCLES, MUSCLE_NAMES, setWord, type Muscle, type Sex } from "@dashboard/shared";
import { useGlide } from "@/hooks/useGlide";
import { useSize } from "@/hooks/useSize";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { cn } from "@/lib/cn";
import { MuscleBodies } from "./MuscleBodies";
import { mapLayout, mapMost, pointersTo } from "./pointers";

/** From a number to its line, and how far along the line a number can still be pressed, in px. */
const GAP = 6;
const OVER = 3;

/** The body with a number pointing at every muscle that had a set. */
export function MuscleMap({ sex, perWeek, weeks, selected, onSelect }: {
  sex: Sex;
  perWeek: Readonly<Record<Muscle, number>>;
  /** How many the figures are of, an average week's if more than one. When it changes, the numbers move to their new places. */
  weeks: number;
  selected: Muscle | null;
  onSelect: (muscle: Muscle) => void;
}) {
  const wide = useWide();
  const view = useViewport();
  const [host, { w }] = useSize<HTMLDivElement>({ w: 353, h: 0 });
  const numbers = useRef<HTMLDivElement>(null);
  useGlide(numbers, `${sex} ${weeks}`);
  // With a mouse on a muscle its number lights, and with it on a number the muscle does.
  const [under, setUnder] = useState<Muscle | null>(null);
  const point = (e: PointerEvent) => {
    if (e.pointerType === "mouse") setUnder(((e.target as Element).closest<HTMLElement | SVGElement>("[data-muscle]")?.dataset.muscle as Muscle | undefined) ?? null);
  };

  const [rem] = useState(() => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
  const { named, text, side, h, room, type, middle } = mapLayout(sex, w, mapMost(wide, view), rem);
  const pointers = pointersTo(new Set(MUSCLES.filter((m) => perWeek[m] > 0)), sex, { h, ...middle, left: side, right: w - side, room });

  return (
    <div ref={host}>
      <div ref={numbers} className="relative" onPointerOver={point} onPointerLeave={() => setUnder(null)}>
        <MuscleBodies sex={sex} sets={perWeek} w={w} h={h} middle={middle} selected={selected} under={under} onTap={onSelect}>
          <g key={`${sex} ${weeks}`} className="arrive pointer-events-none">
            {/* The chosen one last, over the lines it meets. */}
            {[...pointers].sort((a, b) => Number(a.muscle === selected) - Number(b.muscle === selected)).map(({ muscle, spot, path }) => {
              const on = muscle === selected;
              return (
                <g key={muscle}>
                  <path d={path} className="stroke-bg" strokeWidth="4.5" />
                  <path d={path} className={on || muscle === under ? "stroke-text" : "stroke-muted"} strokeWidth={on ? 1.6 : 1} />
                  {/* The chosen one's has a black ring, or it would be lost among its own lines. */}
                  <circle cx={spot.x} cy={spot.y} r={on ? 5 : 2.8} className={on ? "fill-text stroke-bg" : "fill-bg stroke-text"} strokeWidth={on ? 2 : 1.2} />
                </g>
              );
            })}
          </g>
        </MuscleBodies>
        {pointers.map(({ muscle, side: from, y }) => {
          const on = muscle === selected;
          return (
            <button
              key={muscle}
              type="button"
              data-glide={muscle}
              data-muscle={muscle}
              aria-pressed={on}
              aria-label={`${MUSCLE_NAMES[muscle]}, ${halves(perWeek[muscle])} ${setWord(perWeek[muscle])}${weeks > 1 ? " a week" : ""}`}
              onClick={() => onSelect(muscle)}
              className={cn("absolute flex min-w-[44px] items-center gap-2 whitespace-nowrap", from === "front" ? "justify-end" : "flex-row-reverse justify-end")}
              style={{ top: y - room / 2, height: room, [from === "front" ? "right" : "left"]: w - side - OVER, [from === "front" ? "paddingRight" : "paddingLeft"]: GAP + OVER }}
            >
              {named && (
                <span className={on ? "font-bold" : muscle === under ? "" : "text-muted"} style={{ fontSize: text * 0.875 }}>
                  {MUSCLE_NAMES[muscle]}
                </span>
              )}
              <span className={cn("figure", on && "font-semibold")} style={{ fontSize: type }}>
                {halves(perWeek[muscle])}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
