import { useEffect, useState } from "react";
import { mondayOf, shiftISO } from "@dashboard/shared";
import { Band } from "@/components/ui/Band";
import { KeepRoom } from "@/components/ui/KeepRoom";
import { Problem } from "@/components/ui/Problem";
import { Spinner } from "@/components/ui/Spinner";
import { Step } from "@/components/ui/Step";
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
  // Wait for goals (isPending) as they colour the weight change, but not once drawn.
  const [drawn, setDrawn] = useState(false);
  const showWeek = !!review.data && (!goals.isPending || drawn);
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
      <Step label="Previous week" back onClick={() => setWeek(shiftISO(week, -7))} className="h-12 text-text" />
      <Step label="Next week" end={week >= latest} onClick={() => setWeek(shiftISO(week, 7))} className="h-12 text-text" />
    </div>
  );
  const name = <h2 className="lbl">{week === latest ? "Last week" : "Week"}</h2>;
  const dates = <p aria-live="polite" className="place tnum text-[1.625rem] lg:text-[1.75rem] xl:text-4xl">{rangeLabel(week, shiftISO(week, 6), today)}</p>;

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
        // In large text the dates take the whole line, and the arrows go down beside the name.
        <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
          <div className="large-text:col-span-2">{dates}</div>
          <div className="large-text:order-last">{arrows}</div>
          {name}
        </div>
      )}
      {weekFailed ? (
        <Problem onRetry={() => void review.refetch()}>Couldn&apos;t load this week</Problem>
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
        {/* Keyed by the week, so an open "N more" closes when the week changes. */}
        <RecordList key={week} title="Records that week" events={recordsIn(all, week, shiftISO(week, 6))} empty="No records that week" />
      </div>,
      <div key="now" className="min-w-0 lg:col-span-2">
        <RecordList title="This week so far" events={recordsIn(all, mondayOf(today), today)} empty="None yet this week" />
      </div>,
    ]
  ) : (
    <div key="records" className="min-w-0 lg:col-span-2">
      {recordsFailed ? (
        <section>
          <h2 className="place mb-2 text-[1.1875rem]">Records that week</h2>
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
