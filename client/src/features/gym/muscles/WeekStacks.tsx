import { halves, shiftISO } from "@dashboard/shared";
import { useSize } from "@/hooks/useSize";
import { monthShort } from "@/lib/dates";
import { cn } from "@/lib/cn";

/** The tallest stack, the most room from one line to the next, and the room above for a week's figure, in px. */
const TALLEST = 66;
const ROOM = 4;
const FIGURE = 18;

/** A muscle's weeks side by side, a line for every set and half a line for half of one; the weeks the figure above is of are white. */
export function WeekStacks({ weeks, lit, today }: { weeks: readonly number[]; lit: number; today: string }) {
  const [host, { w }] = useSize<HTMLDivElement>({ w: 353, h: 0 });
  const col = w / weeks.length;
  const long = Math.min(26, col * 0.76);
  const room = Math.min(ROOM, TALLEST / Math.max(...weeks, 1));
  const h = Math.ceil(Math.max(...weeks) * room) + 2 + FIGURE;
  // The day each week began, for the month under the first week that starts in it.
  const from = weeks.map((_, i) => shiftISO(today, -7 * (weeks.length - 1 - i) - 6));
  const starts = (i: number) => from[i]?.slice(0, 7) !== from[i - 1]?.slice(0, 7);

  return (
    <div ref={host}>
      <svg role="img" aria-label={`Sets in each week, the latest last: ${weeks.map(halves).join(", ")}`} width={w} style={{ height: `calc(${h + 5}px + 1.2rem)` }} className="block overflow-visible">
        {weeks.map((n, i) => {
          const x = i * col;
          const now = i >= weeks.length - lit;
          const lines = Array.from({ length: Math.ceil(n) }, (_, j) => `M${x} ${h - 1 - j * room}h${j + 1 > n ? long / 2 : long}`);
          return (
            <g key={i}>
              <path d={`M${x} ${h}h${long}`} className="stroke-raised" />
              {/* Never thinner than 1 px: beside one huge week, the lines of the others would fade out. */}
              <path d={lines.join("")} strokeWidth={Math.max(1, Math.min(1.5, room * 0.5))} className={cn("transition-[stroke] duration-200", now ? "stroke-text" : "stroke-muted forced-colors:stroke-dim")} />
              {/* A steady run says its figure once, where it starts, and the latest week always says its own. */}
              {n > 0 && (n !== weeks[i - 1] || i === weeks.length - 1) && (
                <text x={x + long / 2} y={h - lines.length * room - 5} textAnchor="middle" className={cn("figure text-[15px] font-normal transition-[fill] duration-200", now ? "fill-text" : "fill-muted")}>
                  {halves(n)}
                </text>
              )}
              {/* The first has no room for its name when the next starts a week later. */}
              {starts(i) && (i > 0 || !starts(1)) && (
                <text x={x} y={h + 5} dy="1em" className="lbl fill-muted">
                  {monthShort(from[i]!)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
