import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { toLocalISO, type DataSummary } from "@dashboard/shared";
import { exportApi } from "@/api/export";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Arrow } from "@/components/ui/Arrow";
import { Spinner } from "@/components/ui/Spinner";
import { Ticks } from "@/components/ui/Ticks";
import { useDataSummary } from "@/hooks/useDataSummary";
import { useSize } from "@/hooks/useSize";
import { ApiError } from "@/lib/api";
import { dayMonthYear } from "@/lib/dates";
import { loadState } from "@/lib/loadState";
import { n0, noun } from "@/lib/number";
import { RestoreSheet } from "./RestoreSheet";

/** Hands the browser a file to save, through a temporary link. */
function saveJson(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Not revoked at once: Safari can still be reading the blob after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}


/** How many things one line stands for: 1 until the longest row would run out of room, and the same in every row. */
const perTick = (biggest: number, width: number) =>
  [1, 2, 5, 10, 20, 50, 100, 200, 500].find((each) => Math.round(biggest / each) * 2.7 + 1 <= width) ?? 1000;

/** What is stored, as big figures; zero parts left out. */
function Stored({ s }: { s: DataSummary }) {
  const [room, { w }] = useSize<HTMLSpanElement>({ w: 240, h: 0 });
  const rows = [
    [s.weighIns, noun(s.weighIns, "weigh-in")],
    [s.sessions, noun(s.sessions, "session")],
    [s.foodDays, noun(s.foodDays, "day of food", "days of food")],
    [s.habits, noun(s.habits, "habit")],
  ].filter(([n]) => (n as number) > 0) as [number, string][];
  if (rows.length === 0) return <p className="text-muted">Nothing logged yet</p>;
  const each = perTick(Math.max(...rows.map(([n]) => n)), w);
  return (
    // High contrast lays a box behind each figure, which cut the foot off the one above.
    <div className="grid grid-cols-[minmax(78px,max-content)_minmax(0,1fr)] gap-x-4 gap-y-5 forced-colors:gap-y-9 xl:grid-cols-[minmax(104px,max-content)_minmax(0,1fr)] xl:gap-x-[22px] xl:gap-y-[26px]">
      <ul className="contents">
        {rows.map(([n, word], i) => (
          <li key={word} className="col-span-2 grid grid-cols-subgrid items-end">
            <span className="figure text-right text-[78px] xl:text-[112px]">{n0(n)}</span>{" "}
            <span ref={i === 0 ? room : undefined} className="min-w-0 leading-none">
              <span className="block whitespace-nowrap large-text:whitespace-normal xl:text-[1.0625rem]">{word}</span>
              {/* One or two strokes read as a cursor, not a ruler; the room stays, so every word stands level. */}
              <span className="mt-[9px] block h-3.5 overflow-hidden">
                {Math.round(n / each) >= 3 && <Ticks value={n} each={each} tall={10} height={14} />}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {s.since && <p className="col-start-2 text-muted large-text:col-span-2 large-text:col-start-1">stored since {dayMonthYear(s.since).replaceAll(" ", "\u00a0")}</p>}
    </div>
  );
}

/**
 * The stored figures, then the actions on them: two blocks, so a desktop can set them side by side.
 * The download is the user's only backup; it is not a query or mutation, so no toast of its own.
 */
export function YourDataCard({ beside, children }: { beside?: ReactNode; children?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const summary = useDataSummary();
  const { refreshAuth } = useAuth();

  async function onDownload() {
    setBusy(true);
    try {
      saveJson(`dashboard-export-${toLocalISO()}.json`, await exportApi.download());
    } catch (err) {
      // Not a query, so AuthProvider doesn't see a session that ended elsewhere: trying again would never work.
      if (err instanceof ApiError && err.status === 401 && !(await refreshAuth())) return;
      toast.error("Couldn't download your data. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="mt-8 lg:mt-0">
        <h2 className="sr-only">Your data</h2>
        {/* Absent when it failed or there's no signal: the download doesn't depend on it. */}
        {summary.data ? <Stored s={summary.data} /> : loadState(summary).isPending && <Spinner label="Counting" />}
      </div>
      <div className="mt-7 flex flex-col items-start lg:mt-0">
        <Button variant="ghost" loading={busy} onClick={() => void onDownload()}>
          Download my data
          <Arrow />
        </Button>
        <div className="flex flex-wrap gap-x-[34px] lg:flex-col">
          <Button variant="ghost" className="no-underline" onClick={() => setRestoring(true)}>
            Restore…
          </Button>
          {beside}
        </div>
        <RestoreSheet open={restoring} onClose={() => setRestoring(false)} />
        {children && <div className="mt-5 flex w-full flex-col items-start">{children}</div>}
      </div>
    </>
  );
}
