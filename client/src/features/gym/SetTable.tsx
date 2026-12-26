import { setCell, type LastTime, type SheetRow } from "@dashboard/shared";
import { prettyDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { SetRidge } from "./SetRidge";

/** A set's type, smaller the longer it runs. */
const size = (text: string) => (text.length <= 7 ? "text-[min(40px,10vw)]" : text.length <= 9 ? "text-[min(32px,8vw)]" : "text-[min(25px,6.4vw)]");

/** Last time beside the day being logged, set by set. */
export function SetTable({ rows, day, next, last, height, onDelete }: {
  rows: SheetRow[];
  /** The day being logged, in words. */
  day: string;
  next: number;
  last: LastTime | null;
  /** A row's height, in px. */
  height: number;
  onDelete: (id: string) => void;
}) {
  return (
    <table className="w-full table-fixed border-collapse">
      <colgroup>
        <col className="w-px" />
        {last && <col />}
        <col className="w-[68px]" />
        <col />
      </colgroup>
      <thead>
        <tr className="text-left text-[15px]">
          <th scope="col" className="p-0">
            <span className="sr-only">Set</span>
          </th>
          {last && (
            <th scope="col" className="p-0 text-left font-normal whitespace-nowrap text-muted">
              <span className="sr-only">Last </span>
              {prettyDate(last.date)}
            </th>
          )}
          <th aria-hidden="true" />
          <th scope="col" className="p-0 text-left font-normal whitespace-nowrap">
            {day}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {
          const was = row.last ? setCell(row.last) : "—";
          return (
            <tr key={row.n} style={{ height }}>
              <th scope="row" className="p-0">
                <span className="sr-only">Set {row.n}</span>
              </th>
              {last && (
                <td className={cn("figure p-0 leading-none font-[400] whitespace-nowrap", size(was), row.n === next ? "text-text" : "text-muted")}>
                  {was}
                </td>
              )}
              {i === 0 && (
                <td rowSpan={rows.length} className="relative p-0">
                  <SetRidge rows={rows} next={next} row={height} />
                </td>
              )}
              <td className="p-0">
                {row.today ? (
                  <Today n={row.n} id={row.today.id} text={setCell(row.today)} onDelete={onDelete} />
                ) : (
                  <span className="figure text-[32px] text-muted">—</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** A set logged today. Only the cross deletes it: a set is easy to brush with a thumb. */
function Today({ n, id, text, onDelete }: { n: number; id: string; text: string; onDelete: (id: string) => void }) {
  return (
    <div className="flex items-center">
      <span className={cn("figure leading-none font-[400] whitespace-nowrap", size(text))}>{text}</span>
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
