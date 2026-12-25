import type { SheetRow } from "@dashboard/shared";

type Point = [number, number];
const line = (p: Point[]) => (p.length ? "M" + p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L") : "");

/** The sets as stops going south, further east for more reps: last time in grey, today in white over it. */
export function SetRidge({ rows, next, row }: { rows: SheetRow[]; next: number; row: number }) {
  const reps = rows.flatMap((r) => [r.last?.reps, r.today?.reps]).filter((v): v is number => v !== undefined);
  const hi = Math.max(...reps);
  const lo = Math.min(...reps);
  const at = (v: number, i: number): Point => [29 + (hi === lo ? 0 : ((v - (hi + lo) / 2) / (hi - lo)) * 30), (i + 0.5) * row];
  const last = rows.flatMap((r, i) => (r.last ? [at(r.last.reps, i)] : []));
  const today = rows.flatMap((r, i) => (r.today ? [at(r.today.reps, i)] : []));
  const i = rows.findIndex((r) => r.n === next);
  const y = (i + 0.5) * row;
  // Under the last of today's, or between two of them when a deleted set is done again.
  const before = today.filter((p) => p[1] < y);
  const here: Point = [rows[i]?.last ? at(rows[i]!.last!.reps, i)[0] : ((before[before.length - 1] ?? today[0])?.[0] ?? 29), y];
  const base = last.length ? last : [here];
  const ext: Point[] = [[base[0]![0], base[0]![1] - row * 0.34], ...base, [base[base.length - 1]![0], base[base.length - 1]![1] + row * 0.34]];

  return (
    <svg aria-hidden="true" width="58" height={rows.length * row} className="absolute top-0 left-1/2 -translate-x-1/2 overflow-visible">
      <g fill="none">
        {(last.length > 0 ? (["stroke-dim", "stroke-edge", "stroke-raised"] as const) : []).map((tone, k) => (
          <path key={tone} d={line(ext.map(([x, y]) => [x - [5, 11, 18][k]!, y]))} className={tone} />
        ))}
        {last.length > 0 && <path d={line(ext)} className="stroke-muted" strokeWidth="1.5" />}
        {today.length > 0 && <path d={line([...before, here, ...today.slice(before.length)])} className="stroke-accent" strokeWidth="2.5" />}
      </g>
      {last.map(([x, y]) => (
        <circle key={y} cx={x} cy={y} r="4" className="fill-bg stroke-muted" strokeWidth="1.5" />
      ))}
      {today.map(([x, y]) => (
        <circle key={y} cx={x} cy={y} r="5" className="fill-accent" />
      ))}
      <circle cx={here[0]} cy={here[1]} r="10.5" className="fill-bg stroke-accent" strokeWidth="1.5" />
      <circle cx={here[0]} cy={here[1]} r="4.5" className="fill-accent" />
    </svg>
  );
}
