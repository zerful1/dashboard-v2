import { weekdayInitial, type ReviewDay } from "@dashboard/shared";
import { spokenDate } from "@/lib/dates";
import { kg1 } from "@/lib/number";
import { EchoLine } from "@/features/weight/WeightChart";

/** The Monday-to-Sunday drawings of the week: seven equal columns, so they line up down the page. */
const COL = 100;
/** The weight drawing's height in px; its width stretches, so y is true to the pixel. */
const WEIGHT_H = 84;
const WEIGHT_TOP = 18;
const WEIGHT_RANGE = 40;

/** A day's bar as percentages of the strip: up to the target, striped past it. Null: nothing logged. */
export function foodBar(kcal: number | null, target: number | null, scale: number): { fill: number; over: number } | null {
  if (kcal === null || scale <= 0) return null;
  const pct = (n: number) => (n / scale) * 100;
  if (target !== null && kcal > target) return { fill: pct(target), over: pct(kcal - target) };
  return { fill: pct(kcal), over: 0 };
}

/** Each weigh-in at the middle of its day's column; the scale never tighter than 1 kg, centred on the week. */
export function weightPoints(days: ReviewDay[]): { x: number; y: number; kg: number }[] {
  const kgs = days.map((d) => d.weightKg).filter((k): k is number => k !== null);
  if (kgs.length === 0) return [];
  const mid = (Math.min(...kgs) + Math.max(...kgs)) / 2;
  const half = Math.max((Math.max(...kgs) - Math.min(...kgs)) / 2, 0.5);
  return days.flatMap((d, i) =>
    d.weightKg === null
      ? []
      : [{ x: i * COL + COL / 2, y: Math.round((WEIGHT_TOP + ((mid + half - d.weightKg) / (2 * half)) * WEIGHT_RANGE) * 10) / 10, kg: d.weightKg }],
  );
}

export function TrainingDots({ days }: { days: ReviewDay[] }) {
  return (
    <span aria-hidden className="relative grid h-11 grid-cols-7 items-center justify-items-center lg:h-[76px]">
      <span className="absolute inset-x-[7.14%] top-1/2 h-px bg-dim" />
      {days.map((d) => (
        <span
          key={d.date}
          data-part="mark"
          className={d.trained ? "relative h-[15px] w-[15px] rounded-full bg-accent lg:h-[23px] lg:w-[23px]" : "relative h-[7px] w-[7px] rounded-full border border-dim bg-bg"}
        />
      ))}
    </span>
  );
}

/** The target's line across the week, in pieces where it changed. */
export function targetLines(days: ReviewDay[]): { from: number; to: number; target: number }[] {
  const lines: { from: number; to: number; target: number }[] = [];
  days.forEach(({ target }, i) => {
    const last = lines.at(-1);
    if (target === null) return;
    if (last?.to === i && last.target === target) last.to = i + 1;
    else lines.push({ from: i, to: i + 1, target });
  });
  return lines;
}

export function FoodBars({ days }: { days: ReviewDay[] }) {
  const scale = Math.max(0, ...days.flatMap((d) => [d.kcal ?? 0, d.target ?? 0]));
  const share = (n: number) => `${n * 100}%`;
  return (
    <span aria-hidden className="relative mt-3 block h-[88px] lg:mt-0 lg:h-[127px]">
      <span className="grid h-full grid-cols-7">
        {days.map((d) => {
          const bar = foodBar(d.kcal, d.target, scale);
          return (
            <span key={d.date} className="relative h-full w-[18px] justify-self-center lg:w-[34px]">
              {bar ? (
                <>
                  <span className={bar.over > 0 ? "absolute inset-x-0 bottom-0 bg-accent" : "absolute inset-x-0 bottom-0 bg-muted"} style={{ height: `${bar.fill}%` }} />
                  {bar.over > 0 && <span className="bar-over absolute inset-x-0" style={{ bottom: `${bar.fill}%`, height: `${bar.over}%` }} />}
                </>
              ) : (
                <span className="absolute inset-x-1 bottom-0 h-px bg-muted" />
              )}
            </span>
          );
        })}
      </span>
      {/* No target line over an empty week: it would mark a level nothing reached. */}
      {days.some((d) => d.kcal !== null) &&
        targetLines(days).map((l) => (
          <span
            key={l.from}
            data-part="target"
            className="absolute border-t border-dashed border-text"
            style={{ left: share(l.from / 7), width: share((l.to - l.from) / 7), bottom: share(l.target / scale) }}
          />
        ))}
    </span>
  );
}

export function WeightLine({ days }: { days: ReviewDay[] }) {
  const pts = weightPoints(days);
  if (pts.length === 0) return <span className="block h-4" />;
  const left = (x: number) => `${x / (7 * COL) * 100}%`;
  return (
    <span aria-hidden className="relative block" style={{ height: WEIGHT_H }}>
      <svg
        width="100%"
        height={WEIGHT_H}
        viewBox={`0 0 ${7 * COL} ${WEIGHT_H}`}
        preserveAspectRatio="none"
        className="block overflow-visible [&_path]:[vector-effect:non-scaling-stroke]"
      >
        <EchoLine points={pts} />
      </svg>
      {pts.map((p) => (
        <span key={p.x} data-part="weigh-in" className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" style={{ left: left(p.x), top: p.y }}>
          <span className="figure absolute bottom-3 left-1/2 hidden -translate-x-1/2 text-lg font-medium lg:block">{kg1(p.kg)}</span>
        </span>
      ))}
    </span>
  );
}

export function WeekdayRow({ days }: { days: ReviewDay[] }) {
  return (
    <span aria-hidden className="grid grid-cols-7 justify-items-center text-[13px] text-muted">
      {days.map((d) => (
        <span key={d.date}>
          <span className="lg:hidden">{weekdayInitial(d.date)}</span>
          <span className="hidden lg:block">{spokenDate(d.date).slice(0, 3)}</span>
        </span>
      ))}
    </span>
  );
}
