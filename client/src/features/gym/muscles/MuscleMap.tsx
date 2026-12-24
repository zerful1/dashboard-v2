import { useRef, useState } from "react";
import { halves, MUSCLES, MUSCLE_NAMES, setWord, type Muscle, type Sex } from "@dashboard/shared";
import { useGlide } from "@/hooks/useGlide";
import { useSize } from "@/hooks/useSize";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { deskNameSize } from "@/land/PlaceName";
import { cn } from "@/lib/cn";
import { BODIES, standing, TALL } from "./body";
import { MuscleBodies } from "./MuscleBodies";
import { pointersTo } from "./pointers";

/** The room a muscle's name and number take, in rem, as the name grows with the reader's text size. */
const NAME = 9.4;
/** The bodies' own room, in px: with less left between the names, there are only numbers. */
const BODY_ROOM = 400;
/** From a number to its line. */
const GAP = 6;

/** The body with a number pointing at every muscle that had a set. */
export function MuscleMap({ sex, perWeek, selected, onSelect, span }: {
  sex: Sex;
  perWeek: Readonly<Record<Muscle, number>>;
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
  const name = Math.round(NAME * rem);
  const named = w >= BODY_ROOM + 2 * name;
  // Room for the numbers on either side, between the two bodies, and from one number to the next.
  const { side, between, room, type } = named ? { side: name, between: 26, room: 38, type: 30 } : w > 480 ? { side: 44, between: 16, room: 32, type: 27 } : { side: 21, between: 4, room: 25, type: 22 };
  // On a phone the chosen muscle's figures must still show under it; on a desktop, below the page's name, the feet must.
  const most = wide ? Math.max(360, Math.min(700, view.h - deskNameSize(view) * 0.764 - 290)) : Math.max(280, Math.min(460, view.h * 0.385));
  const h = Math.floor(Math.min(most, ((w - 2 * side - between) / (BODIES[sex].front.width + BODIES[sex].back.width)) * TALL));
  const middle = standing(sex, w, h, between);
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
                  <circle cx={spot.x} cy={spot.y} r={on ? 4 : 2.8} className={cn("stroke-text", on ? "fill-text" : "fill-bg")} strokeWidth="1.2" />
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
              aria-label={`${MUSCLE_NAMES[muscle]}, ${halves(perWeek[muscle])} ${setWord(perWeek[muscle])}${span === "month" ? " a week" : ""}`}
              onClick={() => onSelect(muscle)}
              className={cn("group absolute flex min-w-[35px] items-center gap-2 whitespace-nowrap", from === "front" ? "justify-end" : "flex-row-reverse justify-end")}
              style={{ top: y - room / 2, height: room, [from === "front" ? "right" : "left"]: w - side + GAP }}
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
