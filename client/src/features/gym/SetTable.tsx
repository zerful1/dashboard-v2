import { Fragment, type CSSProperties } from "react";
import { setCell, type LastTime, type SheetRow } from "@dashboard/shared";
import { shortDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { SetRidge } from "./SetRidge";

/** The ridge's column, and the room the cross has at the end of today's. */
const RIDGE = 68;
const CROSS = 44;
/** Past this many characters ("30 × L10 R10") the reps go under the weight. */
const ONE_LINE = 10;
/** The widest a character is, in ems: the figures are all one width. */
const EM = 0.41;

/** Last time beside the day being logged, set by set. */
export function SetTable({ rows, day, today, next, last, height, onDelete }: {
  rows: SheetRow[];
  /** The day being logged, in words. */
  day: string;
  today: string;
  next: number;
  last: LastTime | null;
  /** A row's height, in px. */
  height: number;
  onDelete: (id: string) => void;
}) {
  const sets = rows.flatMap((r) => [r.last, r.today].flatMap((s) => (s ? [setCell(s)] : [])));
  const broken = sets.filter((s) => s.length > ONE_LINE);
  // Beside one on two lines, another goes on one if it is no wider than those.
  const most = broken.length ? Math.max(...broken.flatMap(halves).map((l) => l.length)) : ONE_LINE;
  const linesOf = (s: string) => (s.length > most ? halves(s) : [s]);
  const longest = Math.max(1, ...sets.flatMap(linesOf).map((l) => l.length));
  const room = last ? `(100cqw - ${RIDGE + CROSS}px) / 2` : `(100cqw - ${RIDGE + CROSS}px)`;
  // One size for the whole table, as large as its longest set allows: side by side, two sizes read as two weights.
  const type = { "--set": `min(${Math.min(40, broken.length ? Math.floor(height * 0.46) : 40)}px, ${room} / ${(longest * EM).toFixed(2)})` } as CSSProperties;
  return (
    <div className="[container-type:inline-size]">
      <table className="w-full table-fixed border-collapse" style={type}>
        <colgroup>
          <col className="w-px" />
          {last && <col style={{ width: `calc(${room})` }} />}
          <col style={{ width: RIDGE }} />
          <col />
        </colgroup>
        <thead>
          <tr className="text-left text-[0.9375rem]">
            <th scope="col" className="p-0">
              <span className="sr-only">Set</span>
            </th>
            {last && (
              <th scope="col" className="p-0 text-left align-bottom font-normal whitespace-nowrap text-muted large-text:pr-2 large-text:whitespace-normal">
                <span className="sr-only">Last </span>
                {shortDate(last.date, today)}
              </th>
            )}
            <th aria-hidden="true" />
            <th scope="col" className="p-0 text-left align-bottom font-normal whitespace-nowrap">
              {day}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.n} style={{ height }}>
              <th scope="row" className="p-0">
                <span className="sr-only">Set {row.n}</span>
              </th>
              {last && (
                <td className={cn("figure p-0 text-(length:--set) leading-none font-[400]", row.last && row.n === next ? "text-text" : "text-muted")}>
                  {row.last ? <Lines of={linesOf(setCell(row.last))} /> : "—"}
                </td>
              )}
              {i === 0 && (
                <td aria-hidden="true" rowSpan={rows.length} className="relative p-0">
                  <SetRidge rows={rows} next={next} row={height} />
                </td>
              )}
              <td className="figure p-0 text-(length:--set) leading-none font-[400]">
                {row.today ? (
                  <Today n={row.n} id={row.today.id} lines={linesOf(setCell(row.today))} onDelete={onDelete} />
                ) : (
                  <span className="text-muted">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "30 ×" and "L10 R10". */
function halves(set: string): string[] {
  const cut = set.indexOf("×") + 1;
  return [set.slice(0, cut), set.slice(cut + 1)];
}

function Lines({ of }: { of: string[] }) {
  return of.map((line, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className="block whitespace-nowrap">{line}</span>
    </Fragment>
  ));
}

/** A set logged today. Only the cross deletes it: a set is easy to brush with a thumb. */
function Today({ n, id, lines, onDelete }: { n: number; id: string; lines: string[]; onDelete: (id: string) => void }) {
  return (
    <div className="flex items-center">
      <span>
        <Lines of={lines} />
      </span>
      <button
        type="button"
        onClick={() => onDelete(id)}
        // A set still saving has an id the server never issued.
        disabled={id.startsWith("optimistic-")}
        aria-label={`Delete set ${n}`}
        className="-mr-1 ml-auto grid size-11 shrink-0 place-items-center text-muted hover:text-negative disabled:opacity-30"
      >
        <svg width="12" height="12" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M1 1l8 8M9 1L1 9" />
        </svg>
      </button>
    </div>
  );
}
