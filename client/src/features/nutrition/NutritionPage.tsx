import { useMemo, useState } from "react";
import { isRealDate, shiftISO, weekStrip } from "@dashboard/shared";
import type { FoodLogEntry } from "@dashboard/shared";
import { Button } from "@/components/ui/Button";
import { Band } from "@/components/ui/Band";
import { KeepRoom } from "@/components/ui/KeepRoom";
import { Problem } from "@/components/ui/Problem";
import { useDiary } from "@/hooks/useDiary";
import { useFoodDays } from "@/hooks/useFoodDays";
import { useTargets } from "@/hooks/useTargets";
import { useToday } from "@/hooks/useToday";
import { useWide } from "@/hooks/useWide";
import { deriveDay } from "./deriveDay";
import { FoodHeader } from "./FoodHeader";
import { WeekStrip } from "./WeekStrip";
import { DayFigure } from "./DayFigure";
import { DiaryList } from "./DiaryList";
import { LabelStrip } from "./LabelStrip";
import { AddFood } from "./AddFood";
import { AddFoodSheet } from "./AddFoodSheet";
import { EditEntrySheet } from "./EditEntrySheet";
import { CopyDaySheet } from "./CopyDaySheet";
import { TargetsSheet } from "./TargetsSheet";
import { useOpenParam } from "@/hooks/useOpenParam";
import { useSent } from "@/hooks/useSent";

/** The strip's last day and the open day, once the user has picked either. */
interface Picked {
  end: string;
  open: string;
}

export function NutritionPage() {
  const today = useToday();
  const wide = useWide();
  // Only what the user picked is state; until then the strip and open day follow the clock.
  const [picked, setPicked] = useState<Picked | null>(null);
  const end = picked?.end ?? today;
  const open = picked?.open ?? today;
  const from = shiftISO(end, -6);
  // Today open, with the strip ending today, IS following the clock.
  const choose = (next: Picked) => setPicked(next.end === today && next.open === today ? null : next);
  const pickDate = (d: string) => {
    // A typed date isn't capped at today and its year can be anything ("10000-…" crashes the strip).
    if (!isRealDate(d) || d > today) return;
    choose({ end: d >= from && d <= end ? end : d, open: d });
  };
  // The map diary opens a day's food.
  useSent<string>("day", pickDate);
  const moveWeek = (days: number) => {
    const moved = shiftISO(end, days);
    const next = moved > today ? today : moved;
    choose({ end: next, open: next });
  };

  // The page renders its own failure below, so these do not also toast.
  const diary = useDiary(open, { errorToast: false });
  const targets = useTargets({ errorToast: false });
  const week = useFoodDays(from, end, today);
  const failed = (diary.isError && !diary.hasData) || (targets.isError && !targets.hasData);
  const stale = !failed && (diary.isError || targets.isError);

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FoodLogEntry | null>(null);
  const [copying, setCopying] = useState(false);
  const [targeting, setTargeting] = useState(false);
  useOpenParam("targets", () => setTargeting(true));

  const summary = useMemo(() => deriveDay(diary.entries, targets.targets, open), [diary.entries, targets.targets, open]);
  // A conclusion, so it waits for the targets as well as the days (CLAUDE.md, isPending).
  const strip = useMemo(
    () => (week.days && targets.hasData ? weekStrip(week.days, targets.targets, end, today) : null),
    [week.days, targets.hasData, targets.targets, end, today],
  );

  const loading = diary.isPending || targets.isPending;
  const loaded = !failed && !loading;

  const header = (
    <FoodHeader
      date={open}
      today={today}
      wide={wide}
      onDate={pickDate}
      onTargets={() => setTargeting(true)}
      onCopy={loaded ? () => setCopying(true) : undefined}
    />
  );

  const day = failed ? (
    // Distinct from an empty day, and only when nothing is shown: a failed refresh keeps the last good data.
    <Problem
      onRetry={() => {
        if (diary.isError) void diary.refetch();
        if (targets.isError) void targets.refetch();
      }}
    >
      Could not load
      <span className="mt-1 block text-[15px] font-normal font-stretch-normal text-muted">
        Your diary could not be fetched. Check your connection and retry.
      </span>
    </Problem>
  ) : (
    // BOTH, not either: "2,402 left" from an unloaded diary would be a wrong, real-looking number (CLAUDE.md).
    <KeepRoom waiting={loading} label="Loading your day">
      {stale && <p className="mb-3 text-muted">Couldn't refresh — showing saved data.</p>}
      <DayFigure
        summary={summary}
        wide={wide}
        onSetTargets={() => setTargeting(true)}
        action={
          // The one filled action on this screen; a desktop has the panel open instead.
          !wide && (
            <Button className="shrink-0" onClick={() => setAdding(true)}>
              Add food
            </Button>
          )
        }
      />
    </KeepRoom>
  );

  const weekStripView = (
    <WeekStrip
      end={end}
      today={today}
      open={open}
      strip={strip}
      failed={week.failed || (targets.isError && !targets.hasData)}
      todayUnknown={week.isPlaceholder}
      onOpen={(d) => choose({ end, open: d })}
      onPrev={() => moveWeek(-7)}
      onNext={() => moveWeek(7)}
    />
  );

  const meals = !failed && (
    <KeepRoom waiting={loading}>
      <div className="space-y-6">
        <DiaryList entries={diary.entries} onSelect={setEditing} />
        <LabelStrip labels={summary.labels} />
      </div>
    </KeepRoom>
  );

  return (
    <div>
      <h1 className="sr-only">Food</h1>
      {wide ? (
        <>
          <Band>{header}</Band>
          <div className="grid grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)_minmax(0,1.04fr)] items-start gap-x-[clamp(32px,3.5vw,64px)]">
            <div className="fill-down space-y-8">
              {day}
              {weekStripView}
            </div>
            <div>{meals}</div>
            {/* Scrolls inside itself, so a long list of recent foods doesn't run the page on. */}
            <div className="sticky top-14 -mx-2 max-h-[max(440px,calc(100dvh-180px))] min-w-0 overflow-y-auto px-2">
              <AddFood date={open} addEntry={diary.addEntry} />
            </div>
          </div>
        </>
      ) : (
        <div className="fill-down space-y-6">
          {header}
          {day}
          {weekStripView}
          {meals}
        </div>
      )}

      <AddFoodSheet open={adding && !wide} onClose={() => setAdding(false)} date={open} addEntry={diary.addEntry} />
      <EditEntrySheet
        entry={editing}
        onClose={() => setEditing(null)}
        update={diary.updateEntry}
        remove={diary.removeEntry}
      />
      <CopyDaySheet open={copying} onClose={() => setCopying(false)} to={open} copy={diary.copyDay} />
      <TargetsSheet
        open={targeting}
        onClose={() => setTargeting(false)}
        today={today}
        targets={targets.targets}
        addTarget={targets.addTarget}
      />
    </div>
  );
}
