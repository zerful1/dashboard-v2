import { memo, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { daysBetweenISO, nextMonthStart, setCell, shiftISO, type AveragePoint, type LiftChartPoint, type LiftProgress } from "@dashboard/shared";
import { useSize, type Size } from "@/hooks/useSize";
import { dayMonth, listDate, monthTick } from "@/lib/dates";
import { axisDomain } from "@/lib/axisDomain";
import { cn } from "@/lib/cn";
import { kg1 } from "@/lib/number";
import { plainKey } from "@/lib/plainKey";
import { goalPlacement } from "./deriveWeight";

/* Every line drawing in the app, by hand: ground seen from the side, a white line with its echoes fading below it. */

export interface ChartPoint {
  /** YYYY-MM-DD, a string end to end: a Date round trip shifts BST-month weigh-ins by a day. */
  date: string;
  kg: number;
  /** The weigh-in's note, for the readout. */
  note?: string;
}

/** One plotted day: x is days since the range's start. */
export interface WeightRow {
  x: number;
  date: string;
  kg: number;
  avg: number;
  /** More than 7 days after the one before it: the line breaks here. */
  gap?: boolean;
  note?: string;
}

/** Weigh-ins from `start` on a day axis, each with its 7-day average. */
export function weightRows(points: ChartPoint[], line: AveragePoint[], start: string): WeightRow[] {
  const byDate = new Map(line.map((a) => [a.date, a]));
  const rows: WeightRow[] = [];
  for (const p of points) {
    if (p.date < start) continue;
    const a = byDate.get(p.date)!;
    rows.push({
      x: daysBetweenISO(start, p.date),
      date: p.date,
      kg: p.kg,
      avg: a.kg,
      ...(a.gapBefore && rows.length > 0 && { gap: true }),
      ...(p.note && { note: p.note }),
    });
  }
  return rows;
}

/** Ticks every 7 days for one month, else each 1st, unless fewer than two 1sts fall in range, then weekly. */
export function weightTicks(start: string, today: string, weekly: boolean): { x: number; label: string }[] {
  if (!weekly) {
    const months: { x: number; label: string }[] = [];
    for (let d = start.endsWith("-01") ? start : nextMonthStart(start); d <= today; d = nextMonthStart(d)) {
      months.push({ x: daysBetweenISO(start, d), label: monthTick(d) });
    }
    if (months.length >= 2) return months;
  }
  const ticks: { x: number; label: string }[] = [];
  const total = daysBetweenISO(start, today);
  for (let back = 0; back <= total; back += 7) ticks.unshift({ x: total - back, label: dayMonth(shiftISO(today, -back), today) });
  return ticks;
}

/** Whole numbers from `lo` to `hi`, both ends among them, in even steps that leave at most about `most`. */
export function wholeTicks(lo: number, hi: number, most: number): number[] {
  const step = [1, 2, 5, 10, 20, 50].find((s) => (hi - lo) / s <= most) ?? 100;
  const out = [lo];
  for (let v = Math.ceil((lo + 1) / step) * step; v < hi; v += step) {
    if (v - lo >= step * 0.6 && hi - v >= step * 0.6) out.push(v);
  }
  return [...out, hi];
}

/** The labels that fit, keeping the newest: each at least `room` from the one after it. */
export function spaced<T extends { at: number }>(labels: T[], room: number): T[] {
  const out: T[] = [];
  for (const l of [...labels].reverse()) if (!out[0] || out[0].at - l.at >= room) out.unshift(l);
  return out;
}

interface XY {
  x: number;
  y: number;
}
const round = (n: number) => Math.round(n * 10) / 10;
const pathOf = (points: XY[], down = 0) => points.map((p, i) => `${i ? "L" : "M"}${round(p.x)} ${round(p.y + down)}`).join("");

const INK = ["var(--color-muted)", "var(--color-dim)", "var(--color-edge)", "var(--color-raised)"] as const;
/** The ground under a line: each echo a little further down than the last, and a little darker. */
const GROUND = Array.from({ length: 25 }, (_, i) => ({
  down: 2.6 * (i + 1) + 0.21 * (i + 1) * (i + 2),
  ink: INK[i < 3 ? 0 : i < 8 ? 1 : i < 16 ? 2 : 3],
}));

/** Each run of the line with its ground below it. A run of one is a dot: it has nothing to join. */
function Ground({ runs, width }: { runs: XY[][]; width: number }) {
  return (
    <>
      <g fill="none">
        {GROUND.map((g) => (
          <path key={g.down} data-echo d={runs.map((r) => pathOf(r, g.down)).join("")} stroke={g.ink} />
        ))}
      </g>
      {runs.map((r) =>
        r.length === 1 ? (
          <circle key={r[0]!.x} data-lone cx={r[0]!.x} cy={r[0]!.y} r="3" fill="var(--color-accent)" />
        ) : (
          <path key={r[0]!.x} data-line d={pathOf(r)} fill="none" stroke="var(--color-accent)" strokeWidth={width} strokeLinejoin="round" />
        ),
      )}
    </>
  );
}

const WORDS = "text-[13px] font-medium";

/** Left and Right (and Home and End) walk the days; anything else is left alone. */
function stepBy(e: KeyboardEvent, at: number | null, last: number): number | null {
  const to = { ArrowLeft: (at ?? last + 1) - 1, ArrowRight: (at ?? last) + 1, Home: 0, End: last }[plainKey(e)];
  if (to === undefined) return null;
  e.preventDefault();
  return Math.min(last, Math.max(0, to));
}

interface Props {
  /** Every weigh-in, oldest first. */
  points: ChartPoint[];
  /** rollingAverage(points). */
  line: AveragePoint[];
  /** The range's first day. */
  start: string;
  today: string;
  /** The weight goal, drawn dashed; null draws none. */
  goalKg: number | null;
  /** "3 months": for the chart's label. */
  span: string;
  /** Ticks every 7 days (1M) rather than monthly. */
  weekly: boolean;
  /** The page's side margin, in px: a desktop's chart runs from one edge of the window to the other. */
  margin?: number;
}

/** Weight as a coast seen side on: the average is its line, and each weigh-in a dot. Touch or arrow keys read a day. */
export function WeightChart({ points, line, start, today, goalKg, span, weekly, margin = 0 }: Props) {
  const [box, size] = useSize<HTMLDivElement>({ w: 390, h: 290 });
  const rows = useMemo(() => weightRows(points, line, start), [points, line, start]);
  // Kept with its range, so changing the range lets go of the day.
  const [read, setRead] = useState<{ start: string; at: number } | null>(null);
  // Uncovered from the left when the range changes, not on arriving at the page.
  const opened = useRef(start);
  const moved = useRef(false);
  if (opened.current !== start) moved.current = true;

  if (rows.length === 0) return <p className="py-14 text-muted">No weigh-ins in this range</p>;

  const left = margin || 8;
  const right = margin + 40;
  const total = Math.max(1, daysBetweenISO(start, today));
  const x = (days: number) => left + (days / total) * (size.w - left - right);
  const [lo, hi] = axisDomain(rows.flatMap((r) => [r.kg, r.avg]));
  const y = (kg: number) => 34 + ((hi - kg) / (hi - lo)) * (size.h - 82);
  const goal = goalPlacement(rows, rows.map((r) => ({ date: r.date, kg: r.avg })), goalKg);
  const at = read?.start === start && read.at < rows.length ? read.at : null;
  const day = at === null ? null : rows[at]!;
  const setAt = (i: number | null) => setRead(i === null ? null : { start, at: i });

  const readAt = (e: PointerEvent<HTMLElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let near = 0;
    rows.forEach((r, i) => {
      if (Math.abs(x(r.x) - px) < Math.abs(x(rows[near]!.x) - px)) near = i;
    });
    setAt(near);
  };
  const side = { paddingInline: margin || 20 };
  const words = day && `${kg1(day.kg)} kg`;
  const rest = day && `${listDate(day.date, today)}, average ${kg1(day.avg)}`;

  return (
    <div
      ref={box}
      data-solid
      data-noswipe
      role="slider"
      tabIndex={0}
      aria-label={`Weight over ${span}: ${rows.length} weigh-ins and their 7-day average`}
      aria-valuemin={1}
      aria-valuemax={rows.length}
      aria-valuenow={(at ?? rows.length - 1) + 1}
      aria-valuetext={day ? [words, rest, day.note].filter(Boolean).join(", ") : "Left and right arrows read a day"}
      onKeyDown={(e) => {
        const to = stepBy(e, at, rows.length - 1);
        if (to !== null) setAt(to);
      }}
      onPointerDown={readAt}
      onPointerMove={readAt}
      // A finger lifting off keeps the day it read; a mouse leaving lets go of it.
      onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
      onBlur={() => setAt(null)}
      data-reading={day ? "" : undefined}
      className="group/chart no-halo relative h-full cursor-crosshair touch-pan-y touch-pinch-zoom overflow-hidden bg-bg outline-offset-[-2px]"
    >
      <WeightGround
        rows={rows}
        size={size}
        x={x}
        y={y}
        scale={wholeTicks(lo, hi, 6)}
        ticks={weightTicks(start, today, weekly)}
        right={right}
        big={weekly}
        latest={points[points.length - 1]!.date}
        goal={goal === "in" ? goalKg : null}
        fresh={moved.current}
      />
      {day && (
        <svg data-read aria-hidden="true" width={size.w} height={size.h} className="pointer-events-none absolute inset-0">
          <path d={`M${x(day.x)} ${day.note ? 58 : 40}V${size.h - 26}`} stroke="var(--color-accent)" />
          <circle cx={x(day.x)} cy={y(day.kg)} r="5" fill="var(--color-accent)" />
        </svg>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 min-h-6 text-[15px] lg:text-[17px]">
        {day ? (
          // From edge to edge, or a note of two lines left ends of the goal's line sticking out on either side.
          <p className="flex flex-wrap items-baseline gap-x-2.5 bg-bg" style={side}>
            <b className="place text-[17px] lg:text-[21px]">{words}</b>
            <span className="text-muted">{rest}</span>
            {day.note && <span className="line-clamp-2 basis-full wrap-anywhere">{day.note}</span>}
          </p>
        ) : (
          // A goal outside the chart's range is named, not reached for: stretching the axis squashed the line.
          (goal === "below" || goal === "above") && (
            <p className="tnum text-right text-sm text-muted" style={side}>
              Goal {goalKg} kg {goal === "below" ? "↓" : "↑"}
            </p>
          )
        )}
      </div>
    </div>
  );
}

interface GroundProps {
  rows: WeightRow[];
  size: Size;
  x: (days: number) => number;
  y: (kg: number) => number;
  scale: number[];
  ticks: { x: number; label: string }[];
  right: number;
  /** One month: bigger dots. */
  big: boolean;
  latest: string;
  goal: number | null;
  fresh: boolean;
}

/** Everything that stays put while a finger reads along it: redrawn only for a new range or a new size. */
const WeightGround = memo(
  function WeightGround({ rows, size, x, y, scale, ticks, right, big, latest, goal, fresh }: GroundProps) {
    const base = size.h - 26;
    const runs: XY[][] = [];
    for (const r of rows) {
      if (r.gap || runs.length === 0) runs.push([]);
      runs[runs.length - 1]!.push({ x: x(r.x), y: y(r.avg) });
    }
    const dot = big ? 3.4 : rows.length > size.w / 4 ? 1.5 : 2.4;
    return (
      <svg width={size.w} height={size.h} aria-hidden="true" className={cn("absolute inset-0", WORDS)}>
        <svg width={size.w} height={base}>
          <Ground runs={runs} width={2.6} />
          {scale.map((kg) => (
            <path key={kg} d={`M0 ${y(kg)}H${size.w - right + 4}`} stroke="var(--color-dim)" strokeDasharray="1 5" />
          ))}
          {goal !== null && (
            <>
              <path data-goal d={`M0 ${y(goal)}H${size.w - right + 4}`} stroke="var(--color-muted)" strokeDasharray="6 4" />
              <text x={size.w - right - 4} y={y(goal) - 6} textAnchor="end" fill="var(--color-muted)" stroke="var(--color-bg)" strokeWidth="4" paintOrder="stroke" className={y(goal) < 80 ? "group-data-reading/chart:invisible" : undefined}>
                {`Goal ${goal} kg`}
              </text>
            </>
          )}
          {rows.map((r) =>
            r.date === latest ? (
              <circle key={r.date} data-dot="latest" cx={x(r.x)} cy={y(r.kg)} r="4" fill="var(--color-bg)" stroke="var(--color-accent)" strokeWidth="2" />
            ) : (
              <circle key={r.date} data-dot cx={x(r.x)} cy={y(r.kg)} r={dot} fill={r.note ? "var(--color-accent)" : "var(--color-muted)"} stroke="var(--color-bg)" />
            ),
          )}
          {/* A flag stands on a day with a note, and flies back over the chart from its last day. */}
          {rows.map((r) => r.note && <path key={r.date} data-flag d={`M${x(r.x)} ${y(r.kg) - 4}v-16${x(r.x) > size.w - right - 10 ? "h-9l3 3.5-3 3.5h9" : "h9l-3 3.5 3 3.5h-9"}`} fill="var(--color-bg)" stroke="var(--color-accent)" strokeWidth="1.2" />)}
        </svg>
        {fresh && <rect key={rows[0]!.date + rows.length} width={size.w} height={base} fill="var(--color-bg)" className="uncover" />}
        {scale.map((kg) => (
          <text key={kg} data-scale x={size.w - right + 9} y={y(kg) + 4.5} fill="var(--color-muted)">
            {kg}
          </text>
        ))}
        <path d={`M0 ${base}H${size.w}`} stroke="var(--color-dim)" />
        {ticks.map((t) => (
          <path key={t.x} d={`M${x(t.x)} ${base}v6`} stroke="var(--color-muted)" />
        ))}
        {/* The newest is pulled in from the edge, and the one before it gives way if they would meet. */}
        {spaced(ticks.map((t) => ({ at: Math.min(x(t.x), size.w - (t.label.length > 6 ? 60 : 50)), label: t.label })), 58).map((t) => (
          <text key={t.at} data-tick x={t.at} y={size.h - 4} fill="var(--color-muted)">
            {t.label}
          </text>
        ))}
      </svg>
    );
  },
  (a, b) => a.rows === b.rows && a.size === b.size && a.right === b.right && a.goal === b.goal && a.latest === b.latest,
);

/** The 7-day average, null across gaps over 7 days; a point with a break on both sides is `lone`, a dot. */
export function sparklineRows(line: AveragePoint[]): { date: string; kg: number | null; lone: boolean }[] {
  const rows = line.flatMap((p) =>
    p.gapBefore ? [{ date: `${p.date}-gap`, kg: null }, { date: p.date, kg: p.kg }] : [{ date: p.date, kg: p.kg }],
  );
  return rows.map((r, i) => ({ ...r, lone: r.kg !== null && rows[i - 1]?.kg == null && rows[i + 1]?.kg == null }));
}

/** Home's small line of the 7-day average: it fills whatever width it is given, from its lowest to its highest. */
export function WeightSparkline({ line }: { line: AveragePoint[] }) {
  if (line.length < 2) return null;
  const rows = sparklineRows(line);
  const kgs = line.map((p) => p.kg);
  const lo = Math.min(...kgs);
  const tall = Math.max(...kgs) - lo;
  const at = rows.map((r, i) => (r.kg === null ? null : { x: round((i / (rows.length - 1)) * 300), y: round(tall ? 29 - ((r.kg - lo) / tall) * 26 : 16) }));
  const d = at.map((p, i) => (p && !rows[i]!.lone ? `${at[i - 1] ? "L" : "M"}${p.x} ${p.y}` : "")).join("");
  return (
    <svg viewBox="0 0 300 32" preserveAspectRatio="none" aria-hidden="true" className="block h-8 w-full overflow-visible" fill="none" stroke="var(--color-accent)">
      {d && <path data-line d={d} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
      {/* A stroke with round ends and no length: a dot the stretching can't squash. */}
      {at.map((p, i) => p && rows[i]!.lone && <path key={p.x} data-lone d={`M${p.x} ${p.y}h0`} strokeWidth="6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

/** The picked day in words: "75 × 8", then "2 Oct, new high". */
export function liftReadout(p: LiftChartPoint, today: string): [set: string, rest: string] {
  return [setCell(p.set), `${dayMonth(p.date, today)}${p.isBest ? ", new high" : ""}`];
}

/** The day whose column x falls in (the days share the width equally); a tap in a margin takes the nearest day. */
export function dayAt(x: number, plot: { x: number; width: number }, count: number): number {
  const i = Math.floor(((x - plot.x) / plot.width) * count);
  return Math.min(count - 1, Math.max(0, i));
}

/** Two digits need about this much room to stand clear of the next. */
const COUNT_ROOM = 20;

/** Every day's count when they fit side by side; on a crowded chart, only the picked day's. */
export function repCountShown(columnWidth: number, index: number, shown: number): boolean {
  return columnWidth >= COUNT_ROOM || index === shown;
}

const UNIT = { kg: "kg", added: "added kg", reps: "reps" } as const;
/** The strip under a weight line: a bar per day for its reps, its count above it, and the months. */
const REPS = { tall: 28, count: 15, months: 24 };
const STRIP = REPS.tall + REPS.count + REPS.months + 8;

/** One lift over the span: the ground rises with the top set's weight, and a bar under each day counts its reps. */
export function LiftChart({
  points,
  unit,
  today,
  allHistory = false,
  best,
}: {
  points: LiftChartPoint[];
  /** "added": a bodyweight lift's added kg. */
  unit: "kg" | "added" | "reps";
  today: string;
  allHistory?: boolean;
  /** The day of the best set already named above: said again only once a day is picked. */
  best?: string;
}) {
  const [box, size] = useSize<HTMLDivElement>({ w: 350, h: 300 });
  const [picked, setPicked] = useState<number | null>(null);
  if (points.length < 2) return <p className="py-6 text-muted">Not enough sessions to chart yet</p>;

  const weighted = unit !== "reps";
  const count = points.length;
  // A stale pick (the lift's points changed under it) falls back to the latest day.
  const shown = picked !== null && picked < count ? picked : count - 1;
  const plot = { x: 0, width: size.w - 48 };
  const column = plot.width / count;
  const x = (i: number) => plot.x + column * (i + 0.5);
  const base = size.h - (weighted ? STRIP : REPS.months + 2);
  const values = points.map((p) => p.value);
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  // A flat lift runs through the middle, not along the floor.
  const y = (v: number) => (hi === lo ? 26 + (base - 26) * 0.4 : 26 + ((hi - v) / (hi - lo)) * (base - 26) * 0.72);
  const at = points.map((p, i) => ({ x: x(i), y: y(p.value) }));
  const most = Math.max(...points.map((p) => p.set.reps), 1);
  const foot = size.h - REPS.months;
  const bar = Math.min(10, Math.max(2, column * 0.5));
  const months = points.flatMap((p, i) => (i === 0 || p.date.slice(0, 7) !== points[i - 1]!.date.slice(0, 7) ? [{ at: x(i), label: monthTick(p.date) }] : []));
  const [set, rest] = liftReadout(points[shown]!, today);
  const pickAt = (e: PointerEvent<HTMLElement>) => setPicked(dayAt(e.clientX - e.currentTarget.getBoundingClientRect().left, plot, count));
  const edge = size.w - 40;

  return (
    <div>
      <p className={cn("flex flex-wrap items-baseline gap-x-2.5", picked === null && points[shown]!.date === best && "invisible")}>
        <b className="place text-[17px] lg:text-[21px]">{set}</b>
        <span className="text-muted">{rest}</span>
      </p>
      <div
        ref={box}
        data-solid
        data-noswipe
        role="slider"
        tabIndex={0}
        aria-label={`${unit === "kg" ? "Heaviest weight and its reps" : unit === "added" ? "Most added weight and its reps" : "Reps"} per session, ${count} sessions${allHistory ? ", all history" : ""}`}
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={shown + 1}
        aria-valuetext={`${set}, ${rest}`}
        onKeyDown={(e) => {
          const to = stepBy(e, shown, count - 1);
          if (to !== null) setPicked(to);
        }}
        onPointerDown={pickAt}
        // Hover picks on a desktop; on a touch screen a move may be a scroll, not a pick.
        onPointerMove={(e) => e.pointerType === "mouse" && pickAt(e)}
        className="no-halo relative mt-1.5 h-[300px] cursor-crosshair touch-pan-y touch-pinch-zoom bg-bg lg:h-[clamp(235px,100vh-665px,340px)] short:h-[clamp(200px,34vh,300px)]"
      >
        <svg width={size.w} height={size.h} aria-hidden="true" className={cn("absolute inset-0", WORDS)}>
          <svg width={size.w} height={base}>
            <Ground runs={[at]} width={2.4} />
          </svg>
          <path data-shown d={`M${x(shown)} 14V${base}`} stroke="var(--color-accent)" />
          {points.map((p, i) => (
            <circle
              key={p.date}
              data-dot
              cx={at[i]!.x}
              cy={at[i]!.y}
              r={i === shown ? 5 : p.isBest ? Math.min(4.5, column * 0.45) : Math.min(2.6, column * 0.35)}
              fill={i === shown ? "var(--color-bg)" : p.isBest ? "var(--color-accent)" : "var(--color-muted)"}
              stroke={i === shown ? "var(--color-accent)" : "var(--color-bg)"}
              strokeWidth={i === shown ? 2 : 1}
            />
          ))}
          <path d={`M0 ${base}H${size.w}`} stroke="var(--color-dim)" />
          <text x={size.w} y="11" textAnchor="end" fill="var(--color-muted)">
            {UNIT[unit]}
          </text>
          {[hi, ...(at.length && hi !== lo ? [lo] : [])].map((v) => (
            <text key={v} data-scale x={edge} y={y(v) + 5} fill={v === hi ? "var(--color-text)" : "var(--color-muted)"}>
              {Number(v.toFixed(1))}
            </text>
          ))}
          {weighted && (
            <>
              {/* From zero, so a bar's height is its reps. Data, so muted; the picked day white. */}
              {points.map((p, i) => {
                const tall = (p.set.reps / most) * REPS.tall;
                const ink = i === shown ? "var(--color-text)" : "var(--color-muted)";
                return (
                  <g key={p.date}>
                    <rect data-bar x={x(i) - bar / 2} y={foot - tall} width={bar} height={tall} fill={ink} />
                    {repCountShown(column, i, shown) && (
                      <text data-count x={x(i)} y={foot - tall - 4} textAnchor="middle" fill={ink} className="tnum">
                        {p.set.reps}
                      </text>
                    )}
                  </g>
                );
              })}
              <text x={edge} y={foot} fill="var(--color-muted)">
                reps
              </text>
            </>
          )}
          {spaced(months, 40).map((m) => (
            <text key={m.at} data-tick x={m.at} y={size.h - 5} textAnchor={m.at < 14 ? "start" : "middle"} fill="var(--color-muted)">
              {m.label}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}

/** A line with its fading echoes below it, like contours down a slope. For an svg that has worked out its own points. */
export function EchoLine({ points, echoes = [6, 13, 21], width = 2 }: { points: XY[]; echoes?: number[]; width?: number }) {
  if (points.length < 2) return null;
  const first = Math.max(0, INK.length - echoes.length);
  return (
    <g fill="none" strokeLinejoin="round">
      {echoes.map((down, i) => (
        <path key={down} data-echo d={pathOf(points, down)} stroke={INK[Math.min(first + i, INK.length - 1)]} />
      ))}
      <path data-line d={pathOf(points)} stroke="var(--color-accent)" strokeWidth={width} />
    </g>
  );
}

/** A lift as a slope: how steeply it climbs is how much the best has risen. `change` is a share (0.07 is 7%). */
export function LiftSlope({ status, change }: Pick<LiftProgress, "status" | "change">) {
  const c = status === "moving" ? Math.min(0.24, change ?? 0.12) : status === "back" ? Math.max(-0.24, change ?? -0.1) : 0;
  const rise = c === 0 ? 0 : Math.sign(c) * 5 + (c / 0.24) * 25;
  return (
    <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true" className="shrink-0 overflow-hidden">
      {status === "new" ? (
        <circle cx="40" cy="18" r="3.5" fill="var(--color-accent)" />
      ) : status === "old" ? (
        <path d="M2 18H44" stroke="var(--color-muted)" strokeDasharray="3 4" />
      ) : (
        <EchoLine points={[{ x: 2, y: 18 + rise / 2 }, { x: 44, y: 18 - rise / 2 }]} echoes={[6, 12, 19]} width={2.2} />
      )}
    </svg>
  );
}
