import { halves, shiftISO } from "@dashboard/shared";
import { useSize } from "@/hooks/useSize";
import { monthShort } from "@/lib/dates";
import { cn } from "@/lib/cn";

/** The tallest stack, and the most room from one line to the next, in px. */
const TALLEST = 66;
const ROOM = 4;

/** A muscle's weeks side by side, a line for every set and half a line for half of one; the weeks the figure above is of are white. */
export function WeekStacks({ weeks, lit, today }: { weeks: readonly number[]; lit: number; today: string }) {
  const [host, { w }] = useSize<HTMLDivElement>({ w: 353, h: 0 });
  const col = w / weeks.length;
  const long = Math.min(26, col * 0.76);
  const room = Math.min(ROOM, TALLEST / Math.max(...weeks, 1));
  const h = Math.ceil(Math.max(...weeks) * room) + 2;
  // The day each week began, for the month under the first week that starts in it.
  const from = weeks.map((_, i) => shiftISO(today, -7 * (weeks.length - 1 - i) - 6));

  return (
    <div ref={host}>
      <svg role="img" aria-label={`Sets in each week, the latest last: ${weeks.map(halves).join(", ")}`} width={w} height={h + 24} className="block overflow-visible">
        {weeks.map((n, i) => {
          const x = i * col;
          const lines = Array.from({ length: Math.ceil(n) }, (_, j) => `M${x} ${h - 1 - j * room}h${j + 1 > n ? long / 2 : long}`);
          return (
            <g key={i}>
              <path d={`M${x} ${h}h${long}`} className="stroke-raised" />
              <path d={lines.join("")} strokeWidth={Math.min(1.5, room * 0.5)} className={cn("transition-[stroke] duration-200", i >= weeks.length - lit ? "stroke-text" : "stroke-muted")} />
              {i > 0 && from[i]!.slice(0, 7) !== from[i - 1]!.slice(0, 7) && (
                <text x={x} y={h + 18} className="lbl fill-muted">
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
