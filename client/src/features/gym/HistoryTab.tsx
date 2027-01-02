import { useState } from "react";
import { X } from "lucide-react";
import { historyFilterNames, type GridDay, type SessionSummary, type WorkoutSession } from "@dashboard/shared";
import { useSplit } from "@/hooks/useSplit";
import { useToday } from "@/hooks/useToday";
import { useWide } from "@/hooks/useWide";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useHistoryDayNames, useWorkoutHistory } from "@/hooks/useWorkoutHistory";
import { useTrainingGrid } from "@/hooks/useTrainingGrid";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { SidePanel } from "@/components/ui/SidePanel";
import { Spinner } from "@/components/ui/Spinner";
import { Ticks } from "@/components/ui/Ticks";
import { cn } from "@/lib/cn";
import { listDate } from "@/lib/dates";
import { n0, plural } from "@/lib/number";
import { DayFilters } from "./DayFilters";
import { TrainingGrid } from "./TrainingGrid";
import { BESIDE_TABS } from "./besideTabs";
import { SessionDetail, SessionDetailSheet } from "./SessionDetailSheet";

/** Each tick of a session's volume. */
const KG_PER_TICK = 250;

/** Sets and total weight; a session with no weight to total (bodyweight only) counts its lifts instead. */
function Counts({ session: s }: { session: SessionSummary }) {
  const kg = Math.round(s.volume_kg);
  if (s.sets === 0) return <span className="lbl">Cardio</span>;
  if (kg <= 0) return <span className="lbl tnum">{`${plural(s.lifts, "lift")}, ${plural(s.sets, "set")}`}</span>;
  return (
    <>
      <span className="figure block text-[1.5625rem] leading-none font-normal">{n0(kg)}</span>
      <span className="lbl tnum mt-1 block whitespace-nowrap">{`kg, ${plural(s.sets, "set")}`}</span>
    </>
  );
}

function SessionRow({ session: s, today, current, onOpen }: {
  session: SessionSummary;
  today: string;
  current: boolean;
  onOpen: () => void;
}) {
  const date = listDate(s.date, today);
  const gap = date.indexOf(" ") + 1;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={current || undefined}
      className="group grid min-h-[70px] w-full grid-cols-[62px_minmax(0,1fr)_auto] items-center gap-3 large-text:grid-cols-[62px_minmax(0,1fr)] large-text:gap-y-1 border-t border-raised py-2.5 text-left aria-current:bg-raised aria-current:no-halo lg:-mx-3 lg:w-[calc(100%+24px)] lg:px-3"
    >
      {/* The weekday over the date. */}
      <span className="lbl tnum">
        {date.slice(0, gap)}
        <br />
        {date.slice(gap)}
      </span>
      <span className="min-w-0">
        <span className="place block text-[1.1875rem] underline-offset-4 [overflow-wrap:anywhere] group-hover:lg:underline">{s.day_name}</span>
        {s.volume_kg > 0 && (
          <span className="mt-2 block overflow-hidden">
            <Ticks value={s.volume_kg} each={KG_PER_TICK} />
          </span>
        )}
      </span>
      <span className="text-right large-text:col-start-2">
        <Counts session={s} />
      </span>
    </button>
  );
}

/** History: how regularly you train, then every session; a desktop shows the chosen one beside them. */
export function HistoryTab({ onEditInLog, open = null }: {
  onEditInLog: (s: WorkoutSession) => void;
  /** The session to start on. */
  open?: WorkoutSession | null;
}) {
  const today = useToday();
  const wide = useWide();
  const retry = useRetryFailed();
  const [dayName, setDayName] = useState<string | null>(null);
  // A grid day with two sessions narrows the list to them.
  const [onDay, setOnDay] = useState<GridDay<SessionSummary> | null>(null);
  const [active, setActive] = useState<WorkoutSession | null>(open);

  const { split } = useSplit();
  const { data: historicalNames = [] } = useHistoryDayNames();
  const { sessions, hasMore, loadMore, isPending, failed, isFetchingMore, moreFailed } = useWorkoutHistory(dayName);
  const { grid, isPending: gridPending } = useTrainingGrid(today);
  const aim = split.week.filter((slot) => slot !== "rest").length;

  // Current split labels first, then retired names still present in the data, with no hardcoded legacy list.
  const names = historyFilterNames(split.days.map((d) => d.label), historicalNames);
  const pick = (name: string | null) => {
    setOnDay(null);
    setDayName(name);
  };
  const openDay = (day: GridDay<SessionSummary>) => {
    if (day.sessions.length === 1) setActive(day.sessions[0]!);
    else {
      setOnDay(day);
      // A desktop's right column follows the day picked.
      if (wide) setActive(day.sessions[0]!);
    }
  };
  const listed: SessionSummary[] = onDay ? onDay.sessions : sessions;
  const chosen: WorkoutSession | null = wide ? (active ?? listed[0] ?? null) : active;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-[clamp(36px,4vw,72px)] xl:grid-cols-[minmax(0,4.2fr)_minmax(0,4fr)_minmax(0,5fr)]">
      <div className="min-w-0 pb-5 xl:sticky xl:top-14 xl:row-span-2">
        {gridPending ? (
          <Spinner label="Loading your training" />
        ) : grid ? (
          <section aria-label="Last 12 weeks">
            <div className="mb-5 flex items-end gap-3.5">
              <p className="figure -ml-1 text-[104px] font-[250] lg:text-[150px]">{grid.perWeek.toFixed(1)}</p>
              {/* All the room there is: as wide as its words, Safari broke it in two for want of a hundredth of a pixel. */}
              <p className="flex-1 pb-0.5">
                a week
                <br />
                {/* One string: words in pieces each lay their halo over the end of the one before. */}
                <span className="lbl">{`${grid.over === 1 ? "last 7 days" : `last ${grid.over} weeks`}, aim ${aim}`}</span>
              </p>
            </div>
            <TrainingGrid grid={grid} today={today} current={wide ? (chosen?.date ?? null) : null} onOpen={openDay} />
          </section>
        ) : (
          <Problem onRetry={retry}>Couldn&apos;t load your training</Problem>
        )}
      </div>

      <div className="min-w-0 lg:col-start-1 xl:col-start-2 xl:row-start-1 xl:row-span-2">
        <div className="pb-1.5">
          {onDay ? (
            <Button type="button" variant="selected" onClick={() => setOnDay(null)} aria-label={`Show every day, not just ${listDate(onDay.date, today)}`} className="-ml-2.5">
              {listDate(onDay.date, today)}
              <X size={16} aria-hidden="true" />
            </Button>
          ) : (
            <DayFilters names={names} value={dayName} onChange={pick} />
          )}
        </div>

        {!onDay && isPending && <p className="py-4 text-muted">Loading…</p>}
        {!onDay && failed && <Problem onRetry={retry}>Couldn&apos;t load your sessions</Problem>}
        {!onDay && !isPending && !failed && sessions.length === 0 && <p className="py-8 text-muted">No sessions logged yet</p>}

        {listed.map((s) => (
          <SessionRow key={s.id} session={s} today={today} current={wide && chosen?.id === s.id} onOpen={() => setActive(s)} />
        ))}

        {listed.some((s) => s.volume_kg > 0) && (
          <p className="lbl flex items-center gap-2 border-t border-raised pt-3">
            <span className="text-text">
              <Ticks value={5 * KG_PER_TICK} each={KG_PER_TICK} />
            </span>
            each line is {KG_PER_TICK} kg
          </p>
        )}
        {!onDay && hasMore && (
          <Button variant="quiet" onClick={() => void loadMore()} disabled={isFetchingMore}>
            {isFetchingMore ? "Loading…" : moreFailed ? "Couldn't load more. Retry" : "Load more"}
          </Button>
        )}
      </div>

      {wide ? (
        chosen && (
          <SidePanel
            key={chosen.id}
            label={`${chosen.day_name}, ${listDate(chosen.date, today)}`}
            className={cn(BESIDE_TABS, "col-start-2 row-span-2 row-start-1 xl:col-start-3")}
            name={
              <>
                <p className="lbl">{listDate(chosen.date, today)}</p>
                <h2 className="place pb-3 text-[40px] [overflow-wrap:anywhere] short:text-[34px]">{chosen.day_name}</h2>
              </>
            }
          >
            <SessionDetail session={chosen} onEditInLog={onEditInLog} />
          </SidePanel>
        )
      ) : (
        <SessionDetailSheet session={chosen} onClose={() => setActive(null)} onEditInLog={onEditInLog} />
      )}
    </div>
  );
}
