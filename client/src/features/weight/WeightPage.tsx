import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { compositionLine, periodRows, type BodyWeightEntry } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { useWeights } from "@/hooks/useWeights";
import { goalsQueryOptions } from "@/hooks/useGoals";
import { useLiftProgress } from "@/hooks/useLiftStats";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useSent } from "@/hooks/useSent";
import { useToday } from "@/hooks/useToday";
import { useViewport } from "@/hooks/useViewport";
import { useWide } from "@/hooks/useWide";
import { cn } from "@/lib/cn";
import { loadState } from "@/lib/loadState";
import { Band } from "@/components/ui/Band";
import { Button } from "@/components/ui/Button";
import { Problem } from "@/components/ui/Problem";
import { SidePanel } from "@/components/ui/SidePanel";
import { Spinner } from "@/components/ui/Spinner";
import { pageEdge } from "@/layout/edge";
import { deriveWeightSummary, RANGES, rangeStart, type RangeId } from "./deriveWeight";
import { WeightAverage, WeightFacts } from "./WeightHeadline";
import { WeightChart } from "./WeightChart";
import { PeriodDays, periodLabel, PeriodList } from "./PeriodList";
import { QuickWeighIn } from "./QuickWeighIn";
import { WeighInSheet, type WeighInTarget } from "./WeighInSheet";

/** 1M to All: a set of words, the chosen one wide and white. */
function RangePicker({ value, onChange }: { value: RangeId; onChange: (id: RangeId) => void }) {
  return (
    <div role="group" aria-label="Range" className="-mx-2 flex justify-between lg:justify-end lg:gap-2">
      {RANGES.map((r) => (
        <Button key={r.id} variant={r.id === value ? "selected" : "subtle"} aria-pressed={r.id === value} className="min-w-[52px] px-0" onClick={() => onChange(r.id)}>
          {r.id}
        </Button>
      ))}
    </div>
  );
}

export function WeightPage() {
  // One clock for the page: its today goes to every child (CLAUDE.md).
  const today = useToday();
  const { user } = useAuth();
  const { entries, isPending, isError, hasData, saveWeight, deleteWeight } = useWeights();
  const goals = useQuery(goalsQueryOptions(user?.id));
  // Gym's lift statuses, for the composition line: an extra the page never waits for.
  const liftQuery = useLiftProgress(today);
  const retry = useRetryFailed();
  const wide = useWide();
  const view = useViewport();
  const [range, setRange] = useState<RangeId>("3M");
  const [open, setOpen] = useState<string | null>(null);
  const [target, setTarget] = useState<WeighInTarget | null>(null);
  // The map diary opens a day's weigh-in.
  useSent<BodyWeightEntry>("weighIn", (entry) => setTarget({ mode: "edit", entry }));

  const summary = useMemo(() => deriveWeightSummary(entries, today), [entries, today]);
  const spec = RANGES.find((r) => r.id === range)!;
  const start = rangeStart(spec, today, summary.points[0]?.date ?? today);
  const rows = useMemo(() => periodRows(summary.points, spec.period, start, today), [summary.points, spec.period, start, today]);

  // Wait on isPending incl. goals (they colour the rate), but not once drawn.
  const goalsState = loadState(goals);
  const [drawn, setDrawn] = useState(false);
  const ready = !isPending && !(goalsState.isPending && !drawn);
  useEffect(() => {
    if (ready) setDrawn(true);
  }, [ready]);

  const title = <h1 className="sr-only">Weight</h1>;
  if (!ready) {
    return (
      <>
        {title}
        <Spinner label="Loading your weight history" />
      </>
    );
  }
  // Distinguished from empty, and only when nothing is shown: a failed refresh keeps the last good history.
  if (isError && !hasData) {
    return (
      <>
        {title}
        <Problem onRetry={retry}>Couldn&apos;t load your weight history</Problem>
      </>
    );
  }

  const goal = goals.data?.find((g) => g.kind === "weight") ?? null;
  const goalsFailed = !goals.data && goalsState.isError;
  // Nothing to average, so no figure: "No weigh-ins yet" stands in its place.
  const none = summary.latest === null;
  // No lifts while pending, failed or offline with nothing cached: no line and no error, as it's an extra.
  const composition = liftQuery.lifts
    ? compositionLine(summary.fit, liftQuery.lifts.map((l) => l.status), goal)
    : null;
  const facts = <WeightFacts summary={summary} today={today} goal={goal} goalsFailed={goalsFailed} composition={composition} compositionPending={liftQuery.isPending} />;
  const edit = (entry: BodyWeightEntry) => setTarget({ mode: "edit", entry });

  // A desktop always has a row's days open beside the list: the newest with any, until one is chosen.
  const periods = rows.filter((r) => r.kind === "period");
  const chosen = periods.find((r) => r.start === open) ?? periods.find((r) => r.weighIns > 0) ?? null;

  return (
    <div>
      {title}
      {wide ? (
        <>
          <Band>
            <Button variant="ghost" className="font-medium text-muted decoration-dim hover:text-text" onClick={() => setTarget({ mode: "log" })}>
              Another day or a note
            </Button>
          </Band>
          <div className={cn("grid items-end gap-x-[clamp(40px,6vw,110px)]", none ? "grid-cols-[minmax(0,1fr)_340px]" : "grid-cols-[auto_minmax(0,1fr)_270px] xl:grid-cols-[auto_minmax(0,1fr)_340px]")}>
            {!none && <WeightAverage average={summary.average7} />}
            {facts}
            <QuickWeighIn today={today} latest={summary.latest} existing={entries.find((e) => e.date === today) ?? null} save={saveWeight} />
          </div>
        </>
      ) : (
        <>
          {!none && <WeightAverage average={summary.average7} />}
          <div className={cn("flex justify-between gap-4", none ? "items-center" : "mt-8 items-start")}>
            {facts}
            {/* The one white action on this screen. */}
            <Button className="shrink-0" onClick={() => setTarget({ mode: "log" })}>
              Log
            </Button>
          </div>
        </>
      )}

      {summary.points.length > 0 && (
        <>
          <div className="mt-5 short:mt-2">
            <RangePicker
              value={range}
              onChange={(id) => {
                setRange(id);
                setOpen(null);
              }}
            />
          </div>
          {/* On a desktop it takes the room under the figures, so its dates are on the first screen. */}
          <div className="-mx-5 mt-3 h-[290px] lg:mx-[calc(-1*max(var(--m),50vw-840px+var(--m)))] lg:h-[clamp(290px,100vh-580px,420px)] short:h-[max(180px,67.5vh-227px)]">
            <WeightChart
              points={summary.points}
              line={summary.line}
              start={start}
              today={today}
              goalKg={goal?.target_kg ?? null}
              span={spec.span}
              weekly={spec.id === "1M"}
              margin={wide ? pageEdge(view.w) : 0}
            />
          </div>
          <div className="mt-8 grid items-start gap-x-[clamp(48px,6vw,110px)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <PeriodList
              rows={rows}
              kind={spec.period}
              entries={entries}
              goalKg={goal?.target_kg ?? null}
              today={today}
              open={wide ? (chosen?.start ?? null) : open}
              onToggle={(s) => setOpen((o) => (o === s && !wide ? null : s))}
              onSelect={edit}
              beside={wide}
            />
            {wide && chosen && (
              <SidePanel label={periodLabel(chosen, spec.period, today)} name={<h2 className="place pb-2.5 text-[1.1875rem]">{periodLabel(chosen, spec.period, today)}</h2>}>
                {chosen.weighIns === 0 && <p className="text-muted">No weigh-ins yet</p>}
                <PeriodDays row={chosen} entries={entries} today={today} onSelect={edit} big />
              </SidePanel>
            )}
          </div>
        </>
      )}

      <WeighInSheet
        target={target}
        onClose={() => setTarget(null)}
        entries={entries}
        today={today}
        save={saveWeight}
        remove={deleteWeight}
      />
    </div>
  );
}
