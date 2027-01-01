import { trendTone, type BodyWeightEntry, type PeriodKind, type PeriodRow } from "@dashboard/shared";
import { useRem } from "@/hooks/useRem";
import { useSize } from "@/hooks/useSize";
import { cn } from "@/lib/cn";
import { listDate, monthRangeLabel, rangeLabel } from "@/lib/dates";
import { kg1, plural } from "@/lib/number";
import { signed } from "@/features/insights/format";

type Period = Extract<PeriodRow, { kind: "period" }>;

interface Props {
  rows: PeriodRow[];
  kind: PeriodKind;
  /** Every weigh-in, newest first as the API sends them. */
  entries: BodyWeightEntry[];
  goalKg: number | null;
  today: string;
  /** The open row's start, or null. */
  open: string | null;
  onToggle: (start: string) => void;
  onSelect: (entry: BodyWeightEntry) => void;
  /** A desktop shows the chosen row's days beside the list (PeriodDays), not under the row. */
  beside?: boolean;
}

/** The empty "—": decoration, so dim (CLAUDE.md). */
const Dash = () => <span className="text-dim">—</span>;

const weighIns = (n: number) => plural(n, "weigh-in");

export function periodLabel(row: PeriodRow, kind: PeriodKind, today: string): string {
  if (row.kind === "period" && row.current) return kind === "week" ? "This week" : "This month";
  return kind === "week" ? rangeLabel(row.start, row.end, today) : monthRangeLabel(row.start, row.end, today);
}

function spokenChange(row: Period): string {
  if (row.current) return "so far";
  if (row.change === null) return "no change to compare";
  if (row.change === 0) return "no change";
  return `${row.change < 0 ? "down" : "up"} ${Math.abs(row.change).toFixed(1)}`;
}

/** The weigh-ins of one row, newest first; pressing one edits it. */
export function PeriodDays({ row, entries, today, onSelect, big = false }: {
  row: Period;
  entries: BodyWeightEntry[];
  today: string;
  onSelect: (entry: BodyWeightEntry) => void;
  big?: boolean;
}) {
  return entries
    .filter((e) => e.date >= row.start && e.date <= row.end)
    .map((e) => (
      <button
        key={e.id}
        type="button"
        onClick={() => onSelect(e)}
        className={cn(
          "grid w-full items-baseline gap-x-3 text-left hover:bg-accent/5",
          big ? "min-h-[52px] grid-cols-[130px_1fr] border-b border-raised py-2.5" : "min-h-11 grid-cols-[1fr_auto] content-center",
        )}
      >
        <span className="text-muted">{listDate(e.date, today)}</span>
        <span className={big ? "figure text-[32px] font-[350]" : "tnum"}>{kg1(e.weight_kg)} kg</span>
        {e.notes && <span className={cn("text-sm text-muted wrap-anywhere", big ? "col-start-2 mt-1.5 text-[0.9375rem]" : "col-span-2")}>{e.notes}</span>}
      </button>
    ));
}

/** History by week or month as a descent: every average stands at its true weight, joined to the ones either side. */
export function PeriodList({ rows, kind, entries, goalKg, today, open, onToggle, onSelect, beside = false }: Props) {
  const [road, { w }] = useSize<HTMLDivElement>({ w: 190, h: 0 });
  const rem = useRem();
  /** A row's height, and the room right of the heaviest point for its figure. Both grow with the words. */
  const [ROW, FIGURE] = [3.25 * rem, 3.875 * rem];
  const averages = rows.flatMap((r) => (r.kind === "period" && r.average !== null ? [r.average] : []));
  const lo = Math.min(...averages);
  // With no room to spare it stands straight: under nothing, it ran the wrong way.
  const perKg = Math.max(0, w - FIGURE - 6) / Math.max(0.1, Math.max(...averages) - lo);
  const known = rows.map((r) => (r.kind === "period" && r.average !== null ? 6 + (r.average - lo) * perKg : null));
  // A row with no average lets the road pass, halfway between its neighbours.
  const xs = known.map((x, i) => {
    if (x !== null) return x;
    const before = known.slice(0, i).reverse().find((v) => v !== null);
    const after = known.slice(i + 1).find((v) => v !== null);
    return ((before ?? after ?? 6) + (after ?? before ?? 6)) / 2;
  });

  return (
    // The names' column grows with the words, up to a share of the page.
    <div className="[--names:max(112px,min(7rem,38%))] lg:[--names:150px]">
      <h2 className="place mb-2.5 text-[1.1875rem]">{kind === "week" ? "Weeks" : "Months"}</h2>
      <div className="relative grid grid-cols-[var(--names)_minmax(0,1fr)_2.875rem] large-text:grid-cols-[var(--names)_minmax(0,1fr)] lg:grid-cols-[var(--names)_minmax(0,1fr)_3.75rem]" aria-hidden="true">
        <div ref={road} className="col-start-2" />
      </div>
      {rows.map((row, i) => {
        const name = periodLabel(row, kind, today);
        const x = xs[i]!;
        const line = (
          <svg aria-hidden="true" width={w} height={ROW} className="absolute inset-0 overflow-visible">
            <path
              d={`${i > 0 ? `M${(x + xs[i - 1]!) / 2} 0L` : "M"}${x} ${ROW / 2}${i < rows.length - 1 ? `L${(x + xs[i + 1]!) / 2} ${ROW}` : ""}`}
              fill="none"
              stroke="var(--color-muted)"
              strokeWidth="1.5"
              strokeDasharray={row.kind === "empty" ? "4 5" : undefined}
            />
            {known[i] !== null && row.kind === "period" && (
              <circle cx={x} cy={ROW / 2} r="4" fill={row.current ? "var(--color-accent)" : "var(--color-bg)"} stroke="var(--color-accent)" strokeWidth="1.5" />
            )}
          </svg>
        );
        const grid = "relative grid w-full grid-cols-[var(--names)_minmax(0,1fr)_2.875rem] large-text:grid-cols-[var(--names)_minmax(0,1fr)] items-center text-left lg:grid-cols-[var(--names)_minmax(0,1fr)_3.75rem]";
        if (row.kind === "empty") {
          return (
            <div key={row.start} className={grid} style={{ height: ROW }}>
              <span className="leading-tight text-muted">{name}</span>
              <span className="relative h-full">{line}</span>
              <span className="absolute right-0 bg-bg pl-2 text-sm text-muted">no weigh-ins</span>
            </div>
          );
        }
        const isOpen = open === row.start;
        const tone = row.change === null || row.average === null ? null : trendTone(row.average - row.change, row.average, goalKg);
        return (
          <div key={row.start}>
            <button
              type="button"
              {...(beside ? { "aria-pressed": isOpen } : { "aria-expanded": isOpen })}
              aria-label={`${name}: average ${row.average === null ? "none yet" : `${kg1(row.average)} kg`}, ${spokenChange(row)}, ${weighIns(row.weighIns)}`}
              onClick={() => onToggle(row.start)}
              className={cn(grid, beside && isOpen ? "bg-accent/10 shadow-[-12px_0_0_rgb(255_255_255/.1),12px_0_0_rgb(255_255_255/.1)]" : "hover:bg-accent/5")}
              style={{ height: ROW }}
            >
              <span className="leading-tight">
                <span className={cn("lg:text-base", isOpen && "font-bold")}>{name}</span>
                <span aria-hidden="true" className="mt-1.5 flex items-center gap-1">
                  {row.days
                    ? row.days.map((d, k) =>
                        // Neither the future nor the days before any history can be missed.
                        d === "future" || d === "before" ? (
                          <span key={k} className="h-[5px] w-[5px]" />
                        ) : (
                          <span key={k} data-part="mark" className={cn("h-[5px] w-[5px] rounded-full", d === "weighed" ? "bg-accent" : "border border-dim")} />
                        ),
                      )
                    : <span className="-mt-1 text-[0.8125rem] text-muted">{weighIns(row.weighIns)}</span>}
                </span>
              </span>
              <span className="relative h-full">
                {line}
                <span className="figure absolute text-[1.4375rem] font-normal [-webkit-text-stroke:7px_var(--color-bg)] [paint-order:stroke_fill]" style={{ left: x + 10, top: ROW / 2, transform: "translateY(-50%)", lineHeight: 1 }}>
                  {row.average === null ? <Dash /> : kg1(row.average)}
                </span>
              </span>
              <span data-tone={tone ?? undefined} className={cn("tnum text-right text-sm large-text:absolute large-text:right-0 large-text:bottom-0 large-text:leading-none lg:text-[0.9375rem]", tone === "good" && "text-good")}>
                {row.current ? <span className="text-muted">so far</span> : row.change === null ? <Dash /> : signed(row.change, 1)}
              </span>
            </button>
            {isOpen && !beside && (
              <div className="arrive ml-(--names) border-l border-dim py-1 pl-3.5">
                <PeriodDays row={row} entries={entries} today={today} onSelect={onSelect} />
              </div>
            )}
          </div>
        );
      })}
      {averages.length > 1 && perKg > 16 && perKg < w && (
        <p className="ml-[calc(var(--names)+6px)] flex items-center gap-2 pt-3.5 text-sm text-muted">
          <svg width={perKg} height="8" aria-hidden="true">
            <path d={`M.5 0V7H${perKg - 0.5}V0`} fill="none" stroke="var(--color-muted)" />
          </svg>
          1 kg
        </p>
      )}
    </div>
  );
}
