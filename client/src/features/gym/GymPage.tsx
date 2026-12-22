import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getDayName, toLocalISO } from "@dashboard/shared";
import type { Exercise } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { useSplit } from "@/hooks/useSplit";
import { useGymDay } from "@/hooks/useGymDay";
import { useExercises } from "@/hooks/useExercises";
import { useWorkoutDay } from "@/hooks/useWorkoutDay";
import { useLastTimes } from "@/hooks/useLastTimes";
import { useHistoryExerciseNames } from "@/hooks/useExerciseStats";
import { GymHeader } from "./GymHeader";
import { DayPickerSheet } from "./DayPickerSheet";
import { ExerciseList } from "./ExerciseList";
import { ExerciseSheet } from "./ExerciseSheet";
import { SplitEditorSheet } from "./SplitEditorSheet";
import { useOpenParam } from "@/hooks/useOpenParam";
import { RenameExerciseSheet } from "./RenameExerciseSheet";
import { CardioSection } from "./CardioSection";
import { StatsTab } from "./StatsTab";
import { HistoryTab } from "./HistoryTab";
import { PlatesTab } from "./PlatesTab";
import { cn } from "@/lib/cn";
import { Spinner } from "@/components/ui/Spinner";
import { Button } from "@/components/ui/Button";

type SubTab = "log" | "stats" | "history" | "plates";

const SUB_TABS: { key: SubTab; label: string }[] = [
  { key: "log", label: "Log" },
  { key: "stats", label: "Stats" },
  { key: "history", label: "History" },
  { key: "plates", label: "Plates" },
];

export function GymPage() {
  const { user } = useAuth();
  const { split, isPending: splitPending, failed: splitFailed, refetch: refetchSplit } = useSplit();

  // The most recently logged day, for the rest-day fallback in useGymDay.
  const { data: lastLogged } = useQuery({
    queryKey: ["lastLoggedDay", user?.id ?? "anon"],
    queryFn: async () => (await gymApi.getSessions({ limit: 1 }))[0]?.day_type ?? null,
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });

  // A failed split is not loaded either: deciding from the default would latch the rest-day fallback.
  const { dayType, date, selectDay, selectDate, jumpTo } = useGymDay(split, splitPending || splitFailed, lastLogged);

  // Home's Start/Continue may name a swapped day; applied once on arrival, and jumpTo latches against the schedule.
  const location = useLocation();
  const sentDay = (location.state as { gymDay?: number } | null)?.gymDay;
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || sentDay === undefined) return;
    arrived.current = true;
    jumpTo(sentDay, toLocalISO());
  }, [sentDay, jumpTo]);
  const { exercises, addExercise, deleteExercise, reorder, renameExercise } = useExercises(dayType);
  const { session, sets, isPending: setsPending, failed: setsFailed, logSet, deleteSet } = useWorkoutDay(dayType, date);
  const { byName: lastTimes, isPending: lastPending } = useLastTimes(exercises.map((e) => e.exercise_name), date);
  // The list rows want the sets alone; the sheet wants the date as well.
  const lastSets = useMemo(
    () => Object.fromEntries(Object.entries(lastTimes).map(([name, t]) => [name, t.sets])),
    [lastTimes],
  );
  const historyNames = useHistoryExerciseNames();
  // A failed Add set, memoised on the mutation's variables so the sheet refills once per failure.
  const failedSet = useMemo(() => {
    const v = logSet.isError ? logSet.variables : undefined;
    if (!v) return null;
    return { exercise_name: v.exercise_name, reps: "reps" in v ? v.reps : { left: v.reps_left, right: v.reps_right } };
  }, [logSet.isError, logSet.variables]);

  // Insights links to a lift's detail: Stats opens on it once, and any tab tap spends it.
  const [sentLift, setSentLift] = useState(() => {
    const lift = (location.state as { lift?: unknown } | null)?.lift;
    return typeof lift === "string" && lift ? lift : null;
  });
  // The history entry forgets the lift too: Back to Gym and a reload bring its state with them.
  const navigate = useNavigate();
  useEffect(() => {
    if (sentLift !== null) void navigate(location.pathname + location.search, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  const [tab, setTab] = useState<SubTab>(sentLift === null ? "log" : "stats");
  const [editMode, setEditMode] = useState(false);
  const [active, setActive] = useState<Exercise | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  useOpenParam("split", () => setSplitOpen(true));
  const [dayPicker, setDayPicker] = useState(false);

  const activeSets = active
    ? sets.filter((s) => s.exercise_name === active.exercise_name).sort((a, b) => a.set_number - b.set_number)
    : [];

  // After every hook: an unloaded split looks like a default one and would name the wrong day.
  if (splitPending) return <Spinner label="Loading your split" />;
  // Not the default split in its place: that names the wrong day, and logs to it.
  if (splitFailed) {
    return (
      <div className="py-6 text-center">
        <p className="text-sm text-muted">Couldn't load your split.</p>
        <Button variant="ghost" className="mt-2" onClick={() => void refetchSplit()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <GymHeader
        date={date}
        onDate={selectDate}
        dayName={getDayName(split, dayType)}
        onPickDay={() => setDayPicker(true)}
        editMode={editMode}
        onToggleEdit={() => setEditMode((v) => !v)}
        onEditSplit={() => setSplitOpen(true)}
      />

      {/* The header stays on ALL three tabs: hiding it on History would make the Edit-in-Log hand-off look dead. */}
      <div className="flex rounded-full border border-edge p-0.5">
        {SUB_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setSentLift(null);
              setTab(t.key);
            }}
            aria-pressed={tab === t.key}
            className={cn(
              "flex-1 rounded-full py-1.5 text-xs font-medium",
              // Tinted: a selection, not the screen's action.
              tab === t.key ? "bg-accent/10 text-accent" : "text-muted",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "stats" && <StatsTab initialLift={sentLift} />}

      {tab === "plates" && <PlatesTab />}

      {tab === "history" && (
        <HistoryTab
          onEditInLog={(s) => {
            // jumpTo sets day, date and latch; selectDay + selectDate would let lastLoggedDay pull it back.
            jumpTo(s.day_type, s.date);
            setTab("log");
          }}
        />
      )}

      {tab === "log" && (
        <>
          <ExerciseList
            exercises={exercises}
            sets={sets}
            lastSets={lastSets}
            lastPending={lastPending}
            editMode={editMode}
            onOpen={setActive}
            onDelete={(id) => deleteExercise.mutate(id)}
            onReorder={(ids) => reorder.mutate(ids)}
            onRename={setRenaming}
            onAdd={(name) => addExercise.mutate(name)}
            historyNames={historyNames.data ?? []}
          />

          {!editMode && <CardioSection sessionId={session?.id ?? null} date={date} dayType={dayType} />}
        </>
      )}

      <ExerciseSheet
        exercise={active}
        todaySets={activeSets}
        todayPending={setsPending || setsFailed}
        todayFailed={setsFailed}
        last={active ? (lastTimes[active.exercise_name] ?? null) : null}
        lastPending={lastPending}
        failedSet={failedSet}
        onClose={() => setActive(null)}
        onLogSet={(weightKg, reps, isBodyweight, setNumber) => {
          if (!active) return;
          logSet.mutate({
            exercise_name: active.exercise_name,
            set_number: setNumber,
            weight_kg: weightKg,
            is_bodyweight: isBodyweight,
            ...(typeof reps === "number" ? { reps } : { reps_left: reps.left, reps_right: reps.right }),
          });
        }}
        onDeleteSet={(id) => deleteSet.mutate(id)}
      />

      <RenameExerciseSheet
        oldName={renaming}
        dayType={dayType}
        onClose={() => setRenaming(null)}
        isPending={renameExercise.isPending}
        onRename={(newName) => {
          if (renaming) renameExercise.mutate({ oldName: renaming, newName });
          setRenaming(null);
        }}
      />

      <SplitEditorSheet open={splitOpen} onClose={() => setSplitOpen(false)} />

      <DayPickerSheet
        open={dayPicker}
        days={split.days}
        selected={dayType}
        onPick={selectDay}
        onClose={() => setDayPicker(false)}
      />
    </div>
  );
}
