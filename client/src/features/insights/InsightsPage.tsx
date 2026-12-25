import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { mondayOf, shiftISO } from "@dashboard/shared";
import { Band } from "@/components/ui/Band";
import { KeepRoom } from "@/components/ui/KeepRoom";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { useWide } from "@/hooks/useWide";
import { useToday } from "@/hooks/useToday";
import { useGoals } from "@/hooks/useGoals";
import { useRecords, useWeeklyReview } from "@/hooks/useInsights";
import { useHistoryExerciseNames } from "@/hooks/useExerciseStats";
import { rangeLabel } from "@/lib/dates";
import { loadState } from "@/lib/loadState";
import { lastFullWeek } from "./format";
import { WeekRows } from "./WeekRows";
import { WeekHabits } from "./WeekHabits";
import { RecordList } from "./RecordList";
import { recordsIn } from "./recordLine";
import { GoalsSection } from "./GoalsSection";

const SAVED = "Couldn't refresh — showing saved data.";

/** Last week at a glance, the records it set, this week's so far, and the goals. */
export function InsightsPage() {
  // One clock for the page (CLAUDE.md).
  const today = useToday();
  const wide = useWide();
  const latest = lastFullWeek(today);
  // Only a week stepped back to is state: until then the page follows the clock (the Food page's rule).
  const [picked, setPicked] = useState<string | null>(null);
  const week = picked ?? latest;
  const setWeek = (w: string) => setPicked(w >= latest ? null : w);

  const review = useWeeklyReview(week);
  // The week before as well, so stepping back shows it at once.
  useWeeklyReview(shiftISO(week, -7), { enabled: !!review.data });
  const records = useRecords();
  const goals = useGoals();
  const historyNames = useHistoryExerciseNames();
  // Wait for goals (isPending) as they colour the weight change, not when paused offline or once drawn.
  const goalsSettled = !goals.isPending || goals.isPaused;
  const [drawn, setDrawn] = useState(false);
  const showWeek = !!review.data && (goalsSettled || drawn);
  useEffect(() => {
    if (showWeek) setDrawn(true);
  }, [showWeek]);
  // Waiting for a signal with nothing saved counts as failed, or its spinner would hold the rest of the page back for good.
  const weekFailed = !review.data && loadState(review).isError;
  const recordsFailed = !records.data && loadState(records).isError;
  const goalKg = goals.goals.find((g) => g.kind === "weight")?.target_kg ?? null;
  const all = records.data ?? [];

  const arrows = (
    <div className="flex items-center">
      <button type="button" aria-label="Previous week" onClick={() => setWeek(shiftISO(week, -7))} className="grid h-12 w-11 place-items-center">
        <ChevronLeft size={22} strokeWidth={1.5} />
      </button>
      <button
        type="button"
        aria-label="Next week"
        disabled={week >= latest}
        onClick={() => setWeek(shiftISO(week, 7))}
        className="grid h-12 w-11 place-items-center disabled:opacity-30"
      >
        <ChevronRight size={22} strokeWidth={1.5} />
      </button>
    </div>
  );
  const name = <h2 className="lbl">{week === latest ? "Last week" : "Week"}</h2>;
  const dates = <p className="place tnum text-[26px] lg:text-[28px] xl:text-4xl">{rangeLabel(week, shiftISO(week, 6), today)}</p>;

  const weekBlock = (
    <section key="week" aria-label="The week" className="min-w-0 lg:col-span-4">
      {wide ? (
        <Band>
          {/* Arrows over the dates, not beside: two months or another year would reach the page's name. */}
          <div className="flex flex-col items-end">
            <div className="flex items-center gap-3">
              {name}
              {arrows}
            </div>
            {dates}
          </div>
        </Band>
      ) : (
        <div className="mb-3">
          <div className="flex items-center justify-between gap-2">
            {dates}
            {arrows}
          </div>
          {name}
        </div>
      )}
      {review.data && review.isError && <p className="mb-2 text-sm text-muted">{SAVED}</p>}
      {weekFailed ? (
        <Problem onRetry={() => void review.refetch()}>Could not load this week</Problem>
      ) : (
        <KeepRoom waiting={!showWeek} label="Loading the week">
          {review.data && <WeekRows review={review.data} goalKg={goalKg} />}
        </KeepRoom>
      )}
    </section>
  );

  const habits =
    weekFailed || (showWeek && !review.data?.habits.length) ? null : (
      <div key="habits" className="min-w-0 lg:col-span-2">
        <KeepRoom waiting={!showWeek}>{review.data && <WeekHabits habits={review.data.habits} />}</KeepRoom>
      </div>
    );

  const recordBlocks = records.data ? (
    [
      <div key="records" className="min-w-0 lg:col-span-2">
        {records.isError && <p className="mb-2 text-sm text-muted">{SAVED}</p>}
        {/* Keyed by the week, so an open "N more" closes when the week changes. */}
        <RecordList key={week} title="Records that week" events={recordsIn(all, week, shiftISO(week, 6))} empty="No records that week." />
      </div>,
      <div key="now" className="min-w-0 lg:col-span-2">
        <RecordList title="This week so far" events={recordsIn(all, mondayOf(today), today)} empty="None yet this week." />
      </div>,
    ]
  ) : (
    <div key="records" className="min-w-0 lg:col-span-2">
      {recordsFailed ? (
        <section>
          <h2 className="place mb-2 text-[19px]">Records that week</h2>
          <Problem onRetry={() => void records.refetch()}>Couldn't load records</Problem>
        </section>
      ) : (
        <Spinner label="Loading records" />
      )}
    </div>
  );

  const goalsBlock = (
    <div key="goals" className="min-w-0 lg:col-span-2">
      <GoalsSection today={today} historyNames={historyNames.data ?? []} />
    </div>
  );

  // Goals stand beside the week on a desktop and close the page on a phone; keyed, so moving them keeps their sheet.
  const blocks = wide ? [weekBlock, goalsBlock, habits, recordBlocks] : [weekBlock, habits, recordBlocks, goalsBlock];

  return (
    <div>
      <h1 className="sr-only">Insights</h1>
      <div className="grid gap-y-10 fill-down lg:grid-cols-6 lg:items-start lg:gap-x-[clamp(28px,3.4vw,56px)] lg:gap-y-14">{blocks.flat()}</div>
    </div>
  );
}
