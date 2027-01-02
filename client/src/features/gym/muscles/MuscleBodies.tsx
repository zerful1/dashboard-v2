import { useEffect, useMemo, useRef, type MouseEvent, type ReactNode } from "react";
import type { Muscle, Sex } from "@dashboard/shared";
import { useLand } from "@/land/LandProvider";
import { cn } from "@/lib/cn";
import { useMotionSafe } from "@/lib/motion";
import { BODIES, muscleAt, TALL, type Side } from "./body";
import { muscleDrawing } from "./drawMuscles";

const SIDES = ["front", "back"] as const;
/** How far a tap may miss a muscle by, in px, and how far the next head of a shoulder may be for a second tap. */
const REACH = 14;
const AGAIN = 8;
/** On a phone these share 15 px, so a tap can only guess between them. */
const HEADS: readonly Muscle[] = ["front-delts", "side-delts", "rear-delts"];
/** The canvas is black whatever the theme, so high contrast's own colours could be black on it. */
const ON_BLACK = "forced-colors:[--color-text:white] forced-colors:[--color-accent:white] forced-colors:[--color-dim:gray] forced-colors:[--color-edge:dimgray]";

type Sets = Readonly<Record<Muscle, number>>;

/** One side's muscles, filled with the land's lines. A change fades in over the drawing before it. */
function Fill({ sex, side, middle, h, sets }: { sex: Sex; side: Side; middle: number; h: number; sets: Sets }) {
  const land = useLand();
  const safe = useMotionSafe();
  const host = useRef<HTMLDivElement>(null);
  const draw = useMemo(() => land && muscleDrawing(sex, side, land, h), [sex, side, land, h]);
  useEffect(() => {
    if (!draw) return;
    const fill = () => {
      const canvas = draw(sets);
      if (!canvas || !host.current) return;
      const before = [...host.current.children];
      const clear = () => before.forEach((c) => c.remove());
      host.current.append(canvas);
      if (safe && canvas.animate) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 240).finished.then(clear, clear);
      else clear();
    };
    // After the next paint: on a slow phone the lines are most of the work, and the outlines and numbers answer the tap first.
    let later: ReturnType<typeof setTimeout>;
    const frame = requestAnimationFrame(() => (later = setTimeout(fill)));
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
    };
  }, [draw, sets, safe]);
  return <div ref={host} data-own-ground className="absolute top-0 *:absolute *:top-0 *:left-0" style={{ left: middle - (BODIES[sex][side].width * h) / TALL / 2 }} />;
}

/** A body from the front and the back, each muscle's lines closer, wider and whiter the more sets it had. For fingers and pointers: what it says must be in words nearby. */
export function MuscleBodies({ sex, sets, w, h, middle, selected = null, under = null, onTap, children }: {
  sex: Sex;
  sets: Sets;
  w: number;
  h: number;
  /** The middle of each side, from `standing`. */
  middle: Record<Side, number>;
  selected?: Muscle | null;
  /** The one a mouse is on, here or at its number. */
  under?: Muscle | null;
  onTap: (muscle: Muscle) => void;
  /** Drawn over the bodies, in px. */
  children?: ReactNode;
}) {
  const k = h / TALL;
  /** What the last tap chose: a number can have chosen another since. */
  const tapped = useRef<Muscle | null>(null);
  const tap = (e: MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const side = Math.abs(x - middle.front) < Math.abs(x - middle.back) ? "front" : "back";
    const near = (reach: number, among?: readonly Muscle[]) => muscleAt(BODIES[sex][side], (x - middle[side]) / k, y / k, reach / k, among);
    let muscle = near(REACH);
    if (!muscle) return;
    // Tapped again where a tap chose the wrong head of a shoulder, it is the next one's turn.
    if (HEADS.includes(muscle) && muscle === selected && muscle === tapped.current) muscle = near(AGAIN, HEADS.filter((m) => m !== muscle)) ?? muscle;
    tapped.current = muscle;
    onTap(muscle);
  };
  return (
    <div onClick={tap} className="relative" style={{ width: w, height: h }}>
      {SIDES.map((side) => (
        <Fill key={side} sex={sex} side={side} middle={middle[side]} h={h} sets={sets} />
      ))}
      <svg aria-hidden="true" width={w} height={h} fill="none" className="absolute inset-0 overflow-visible">
        {SIDES.map((side) => (
          <g key={side} transform={`translate(${middle[side]} 0) scale(${k})`} className={cn("*:[vector-effect:non-scaling-stroke]", ON_BLACK)}>
            <path d={BODIES[sex][side].outline} className="stroke-dim" />
            <path d={BODIES[sex][side].plain} className="stroke-edge" />
            {BODIES[sex][side].shapes.map(([muscle, d]) => (
              <path
                key={muscle}
                data-muscle={muscle}
                d={d}
                className={cn(
                  "cursor-pointer transition-[fill,stroke,stroke-width] duration-200 [pointer-events:all] hover:stroke-text",
                  muscle === selected ? "fill-accent/25" : "fill-transparent",
                  muscle === selected || muscle === under ? "stroke-text" : sets[muscle] ? "stroke-dim" : "stroke-edge",
                )}
                // Thinner on a small body, where a shoulder's side is only 4 px across and would be all edge.
                strokeWidth={muscle === selected ? Math.min(1.8, h / 200) : undefined}
              />
            ))}
          </g>
        ))}
        {children}
      </svg>
    </div>
  );
}
