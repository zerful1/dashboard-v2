import { useRef, useState } from "react";
import { halves, MUSCLES, MUSCLE_NAMES, setWord, type Muscle, type Sex } from "@dashboard/shared";
import { useGlide } from "@/hooks/useGlide";
import { useSize } from "@/hooks/useSize";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { deskNameSize } from "@/land/PlaceName";
import { cn } from "@/lib/cn";
import { MuscleBodies } from "./MuscleBodies";
import { mapLayout, pointersTo } from "./pointers";

/** The room a muscle's name and number take, in rem, as the name grows with the reader's text size. */
const NAME = 9.4;
/** From a number to its line, and how far along the line a number can still be pressed, in px. */
const GAP = 6;
const OVER = 3;

/** The body with a number pointing at every muscle that had a set. */
export function MuscleMap({ sex, perWeek, averaged, selected, onSelect, span }: {
  sex: Sex;
  perWeek: Readonly<Record<Muscle, number>>;
  /** Whether each figure is an average week's. */
  averaged: boolean;
  selected: Muscle | null;
  onSelect: (muscle: Muscle) => void;
  /** What the figures are of; when it changes, the numbers move to their new places. */
  span: "week" | "month";
}) {
  const wide = useWide();
  const view = useViewport();
  const [host, { w }] = useSize<HTMLDivElement>({ w: 353, h: 0 });
  const numbers = useRef<HTMLDivElement>(null);
  useGlide(numbers, `${sex} ${span}`);

  const [rem] = useState(() => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
  // On a phone the chosen muscle's figures must still show under it; on a desktop, below the page's name, the feet must.
  const most = wide ? Math.max(360, Math.min(700, view.h - deskNameSize(view) * 0.764 - 290)) : Math.max(280, Math.min(460, view.h * 0.385));
  const { named, side, h, room, type, middle } = mapLayout(sex, w, most, Math.round(NAME * rem));
  const pointers = pointersTo(new Set(MUSCLES.filter((m) => perWeek[m] > 0)), sex, { h, ...middle, left: side, right: w - side, room });

  return (
    <div ref={host}>
      <div ref={numbers} className="relative">
        <MuscleBodies sex={sex} sets={perWeek} w={w} h={h} middle={middle} selected={selected} onTap={onSelect}>
          <g key={`${sex} ${span}`} className="arrive pointer-events-none">
            {/* The chosen one last, over the lines it meets. */}
            {[...pointers].sort((a, b) => Number(a.muscle === selected) - Number(b.muscle === selected)).map(({ muscle, spot, path }) => {
              const on = muscle === selected;
              return (
                <g key={muscle}>
                  <path d={path} className="stroke-bg" strokeWidth="4.5" />
                  <path d={path} className={on ? "stroke-text" : "stroke-muted"} strokeWidth={on ? 1.6 : 1} />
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
              aria-pressed={on}
              aria-label={`${MUSCLE_NAMES[muscle]}, ${halves(perWeek[muscle])} ${setWord(perWeek[muscle])}${averaged ? " a week" : ""}`}
              onClick={() => onSelect(muscle)}
              className={cn("group absolute flex min-w-[44px] items-center gap-2 whitespace-nowrap", from === "front" ? "justify-end" : "flex-row-reverse justify-end")}
              style={{ top: y - room / 2, height: room, [from === "front" ? "right" : "left"]: w - side - OVER, [from === "front" ? "paddingRight" : "paddingLeft"]: GAP + OVER }}
            >
              {named && <span className={cn("text-sm", on ? "font-bold" : "text-muted group-hover:text-text")}>{MUSCLE_NAMES[muscle]}</span>}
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
