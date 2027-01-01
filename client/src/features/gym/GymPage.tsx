import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getDayName, type Exercise, type WorkoutSession } from "@dashboard/shared";
import { useComesBack } from "@/hooks/useComesBack";
import { useSplit } from "@/hooks/useSplit";
import { useGymDay } from "@/hooks/useGymDay";
import { useExercises } from "@/hooks/useExercises";
import { useRetryFailed } from "@/hooks/useRetryFailed";
import { useWorkoutDay } from "@/hooks/useWorkoutDay";
import { useLastTimes } from "@/hooks/useLastTimes";
import { useShortWait } from "@/hooks/useShortWait";
import { useHistoryExerciseNames } from "@/hooks/useExerciseStats";
import { useSent } from "@/hooks/useSent";
import { useToday } from "@/hooks/useToday";
import { useWide } from "@/hooks/useWide";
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
import { ProblemStop } from "./ProblemStop";
import { MusclesTab } from "./muscles/MusclesTab";
import { cn } from "@/lib/cn";
import { shortDate } from "@/lib/dates";
import { KeepRoom } from "@/components/ui/KeepRoom";
import { Spinner } from "@/components/ui/Spinner";
import { Button } from "@/components/ui/Button";
import { Tabs } from "@/components/ui/Tabs";
import { Problem } from "@/components/ui/Problem";

type SubTab = "log" | "stats" | "history" | "plates" | "muscles";

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: "log", label: "Log" },
  { id: "stats", label: "Stats" },
  { id: "history", label: "History" },
  { id: "plates", label: "Plates" },
  { id: "muscles", label: "Muscles" },
];

/** A word under the page for something done now and then. */
const QUIET = "px-0 underline decoration-dim decoration-1 underline-offset-[6px]";

export function GymPage() {
  const { split, isPending: splitPending, failed: splitFailed, refetch: refetchSplit } = useSplit();

  const today = useToday();
  const { dayType, date, isPending: dayPending, looking, selectDay, selectDate, jumpTo } = useGymDay(split, splitPending || splitFailed, today);

  // Home's Start/Continue may name a swapped day.
  const location = useLocation();
  useSent<number>("gymDay", (day) => jumpTo(day, today));
  const { exercises, isPending: exercisesPending, isError: exercisesFailed, refetch: refetchExercises, addExercise, deleteExercise, reorder, renameExercise } =
    useExercises(dayType);
  const { session, sets, isPending: setsPending, failed: setsFailed, logSet, deleteSet } = useWorkoutDay(dayType, date);
  const retry = useRetryFailed();
  // The panel's and the sheet's choice, by id, so a refetch or a resize keeps the same one open.
  const [picked, setPicked] = useState<string | null>(null);
  // The desktop's panel is always open: it starts on the next one to do, and stays there as sets are logged.
  const [first, setFirst] = useState<string | null>(null);
  // What was logged that day but isn't on the day's list (an old split, a removed exercise) gets a row too.
  // One that is open keeps its row with no sets left, so a set can be deleted and logged again.
  const extraId = `logged:${date}:${dayType}:`;
  const extras: Exercise[] = exercisesPending
    ? []
    : [...new Set([...sets.map((s) => s.exercise_name), ...[picked, first].flatMap((id) => (id?.startsWith(extraId) ? [id.slice(extraId.length)] : []))])]
        .filter((name) => !exercises.some((e) => e.exercise_name === name))
        .map((name, i) => ({ id: extraId + name, user_id: "", day_type: dayType, exercise_name: name, sort_order: exercises.length + i }));
  const listed = [...exercises, ...extras];
  const { byName: lastTimes, isPending: lastPending, unknown: lastUnknown, failed: lastFailed } = useLastTimes(listed.map((e) => e.exercise_name), date);
  // A stop moves east by its weight, and a long name then wraps: shown before its figures, the list jumped as they came.
  const settling = useShortWait(exercisesPending ? null : `${date}:${dayType}`, setsPending || lastPending);
  const historyNames = useHistoryExerciseNames();
  // A failed Add set, memoised on the mutation's variables so the sheet refills once per failure.
  const failedSet = useMemo(() => {
    const v = logSet.isError ? logSet.variables : undefined;
    if (!v) return null;
    const { exercise_name, set_number, weight_kg, is_bodyweight } = v;
    return { exercise_name, set_number, weight_kg, is_bodyweight, reps: "reps" in v ? v.reps : { left: v.reps_left, right: v.reps_right } };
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
  // The map diary opens a day's session: History starts on it, and a tab tap spends it.
  const [sentSession, setSentSession] = useState<WorkoutSession | null>(null);
  useSent<WorkoutSession>("session", (s) => {
    setSentSession(s);
    setTab("history");
  });
  const [editMode, setEditMode] = useState(false);
  const [editButton, closesEditing] = useComesBack();
  const wide = useWide();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  useOpenParam("split", () => setSplitOpen(true));
  const [dayPicker, setDayPicker] = useState(false);

  const logged = new Set(sets.map((s) => s.exercise_name));
  const next = exercises.find((e) => !logged.has(e.exercise_name));
  const tapped = listed.find((e) => e.id === picked);
  const panelled = tapped ?? listed.find((e) => e.id === first);
  if (wide && !panelled && !setsPending && listed.length > 0) setFirst((next ?? listed[0]!).id);
  const active = (wide ? panelled : tapped) ?? null;

  const activeSets = active
    ? sets.filter((s) => s.exercise_name === active.exercise_name).sort((a, b) => a.set_number - b.set_number)
    : [];

  // After every hook: an unloaded split looks like a default one and would name the wrong day. So would the schedule, with another day begun.
  if (splitPending || dayPending) return <Spinner label="Loading your split" />;
  // Not the default split in its place: that names the wrong day, and logs to it.
  if (splitFailed) return <Problem onRetry={() => void refetchSplit()}>Couldn&apos;t load your split</Problem>;

  const splitName = getDayName(split, dayType);
  // A day already logged keeps the name it was logged under: day_type is reused across splits.
  const dayName = session?.day_name ?? splitName;
  // To the exercise before or after, without going back to the list.
  const at = active ? listed.indexOf(active) : -1;
  const step = (e: Exercise | undefined) => (e ? { name: e.exercise_name, go: () => setPicked(e.id) } : null);
  const showLog = tab === "log" && !editMode;
  // What was logged is listed all the same, but it isn't the day's list, so there is nothing to count it against.
  const listFailed = exercisesFailed && exercises.length === 0;
  const count =
    showLog && !setsPending && !setsFailed && !listFailed && listed.length > 0
      ? { done: listed.filter((e) => logged.has(e.exercise_name)).length, of: listed.length }
      : null;

  // The date and the day are what is being logged, so they stand over Log alone. Edit in Log lands there.
  const header =
    tab === "log" && (wide || !editMode) ? (
      <GymHeader
        date={date}
        today={today}
        onDate={selectDate}
        dayName={dayName}
        onPickDay={() => setDayPicker(true)}
        count={count}
        wide={wide}
      />
    ) : (
      <h1 className="sr-only">Gym</h1>
    );

  return (
    <div>
      {/* A desktop's stands beside the page's name. A phone's goes under the tabs, or they would move from under the finger. */}
      {wide && header}

      <Tabs
        tabs={SUB_TABS}
        value={tab}
        onChange={(t) => {
          setSentLift(null);
          setSentSession(null);
          setTab(t);
        }}
        // Five only just fit a 375 px phone.
        className="mb-4 max-[359px]:gap-0 max-[359px]:*:px-[7px] lg:mb-8 lg:text-[1.0625rem] short:mb-4"
      />

      <div role="tabpanel" aria-label={SUB_TABS.find((t) => t.id === tab)!.label} className="fill-down">
        {!wide && header}

        {/* In a box of their own, where the focus stays when a second try takes Retry away. With the tabs in it, the next stop would be Log. */}
        <div>
          {tab === "stats" && <StatsTab initialLift={sentLift} />}

          {tab === "plates" && <PlatesTab />}

          {tab === "muscles" && <MusclesTab />}

          {tab === "history" && (
            <HistoryTab
              key={sentSession?.id}
              open={sentSession}
              onEditInLog={(s) => {
                jumpTo(s.day_type, s.date);
                setTab("log");
              }}
            />
          )}
        </div>

        <div className={cn(showLog && "lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-x-[clamp(36px,4vw,72px)]")}>
          {tab === "log" &&
            (listFailed && listed.length === 0 ? (
              <Problem onRetry={() => void refetchExercises()}>Couldn&apos;t load this day&apos;s exercises</Problem>
            ) : (
              <KeepRoom waiting={exercisesPending || looking || settling} label="Loading the day">
                <ExerciseList
                  // Edit mode is the day's list alone.
                  exercises={editMode ? exercises : listed}
                  sets={sets}
                  lastTimes={lastTimes}
                  lastUnknown={lastUnknown}
                  todayUnknown={setsPending || setsFailed}
                  selectedId={active?.id}
                  editMode={editMode}
                  title={wide ? "Edit exercises" : splitName}
                  onEdit={() => setEditMode(true)}
                  onDone={() => {
                    closesEditing();
                    setEditMode(false);
                  }}
                  onOpen={(e) => setPicked(e.id)}
                  onDelete={(id) => deleteExercise.mutate(id)}
                  onReorder={(ids) => reorder.mutate(ids)}
                  onRename={setRenaming}
                  onAdd={(name) => addExercise.mutateAsync(name)}
                  historyNames={historyNames.data ?? []}
                >
                  {(listFailed || setsFailed || lastFailed) && (
                    <ProblemStop onRetry={retry}>
                      {listFailed ? "Couldn't load the rest of this day" : setsFailed ? "Couldn't load what you logged" : "Couldn't load last time"}
                    </ProblemStop>
                  )}
                  <CardioSection dayType={dayType} date={date} here={!setsPending && !setsFailed && exercises.length > 0 && !next} />
                </ExerciseList>
              </KeepRoom>
            ))}

          {/* Hidden rather than gone on a desktop's other tabs, so a half-typed set waits there. The padding is room for the
              rings round what has the focus, which a box that scrolls cuts off. */}
          <div hidden={wide && !showLog} className="lg:sticky lg:top-14 lg:-m-1 lg:max-h-[calc(100dvh-152px)] lg:overflow-y-auto lg:p-1">
            <ExerciseSheet
              panel={wide}
              date={date}
              today={today}
              day={date === today ? "Today" : shortDate(date, today)}
              exercise={active}
              todaySets={activeSets}
              todayPending={setsPending || setsFailed}
              todayFailed={setsFailed}
              last={active ? (lastTimes.get(active.exercise_name) ?? null) : null}
              lastUnknown={lastUnknown}
              failedSet={failedSet}
              onClose={() => setPicked(null)}
              previous={at > 0 ? step(listed[at - 1]) : null}
              next={at >= 0 ? step(listed[at + 1]) : null}
              onLogSet={(weightKg, reps, isBodyweight, setNumber) =>
                logSet.mutateAsync({
                  exercise_name: active!.exercise_name,
                  set_number: setNumber,
                  weight_kg: weightKg,
                  is_bodyweight: isBodyweight,
                  ...(typeof reps === "number" ? { reps } : { reps_left: reps.left, reps_right: reps.right }),
                })
              }
              onDeleteSet={(id) => deleteSet.mutate(id)}
            />
          </div>
        </div>

        {/* Below every tab, so the split stays one tap away. */}
        <div className="mt-6 flex flex-wrap gap-x-8">
          <Button variant="subtle" className={QUIET} onClick={() => setSplitOpen(true)}>
            Edit split
          </Button>
          {/* A day with nothing on it says Add exercises on its road. */}
          {showLog && listed.length > 0 && (
            <Button ref={editButton} variant="subtle" className={QUIET} onClick={() => setEditMode(true)}>
              Edit exercises
            </Button>
          )}
        </div>
      </div>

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
