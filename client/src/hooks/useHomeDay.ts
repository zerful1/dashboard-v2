import { useMemo } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { dayLifts, deriveHome, mondayOf, nextUp, plannedDays, shiftISO, todaysWorkout, workoutProgress, type HomeTop, type WorkoutProgress } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { useSplit } from "@/hooks/useSplit";
import { useWeights } from "@/hooks/useWeights";
import { useDiary } from "@/hooks/useDiary";
import { useTargets } from "@/hooks/useTargets";
import { useTimeOff } from "@/hooks/useTimeOff";
import { goalsQueryOptions } from "@/hooks/useGoals";
import { exercisesQueryOptions } from "@/hooks/useExercises";
import { workoutDayQueryOptions } from "@/hooks/useWorkoutDay";
import { cardioQueryOptions } from "@/hooks/useCardio";
import { deriveWeightSummary } from "@/features/weight/deriveWeight";
import { deriveDay } from "@/features/nutrition/deriveDay";
import { gymApi } from "@/api/gym";
import { loadState } from "@/lib/loadState";

/** One page-1 fetch answers the week line; its key must not match useWorkoutHistory's infinite query. */
const RECENT_LIMIT = 20;

/** A query as Home reads it: waiting for a signal with nothing saved is failed (lib/loadState.ts). */
const read = <T,>(query: UseQueryResult<T>) => ({ data: query.data, ...loadState(query) });

/** What Home shows for today; isPending spans every source, as a half-loaded day flashes the wrong hero. */
export function useHomeDay(today: string) {
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const { split, isPending: splitPending, failed: splitFailed } = useSplit();
  const weights = useWeights();
  const diary = useDiary(today);
  const targets = useTargets();
  const goals = read(useQuery(goalsQueryOptions(user?.id)));
  const { timeOff, isPending: offPending } = useTimeOff();
  const sessions = read(
    useQuery({
      queryKey: ["homeSessions", userId],
      queryFn: () => gymApi.getSessions({ limit: RECENT_LIMIT }),
      enabled: !!user,
    }),
  );

  const home = useMemo(() => deriveHome(split, sessions.data ?? [], today), [split, sessions.data, today]);
  // A session already logged today wins over the schedule; until sessions arrive it is the scheduled day.
  const workoutToday = useMemo(
    () =>
      todaysWorkout(
        home.today.dayType === null ? null : { dayType: home.today.dayType, label: home.today.label },
        sessions.data ?? [],
        today,
      ),
    [home.today.dayType, home.today.label, sessions.data, today],
  );
  const dayType = workoutToday?.dayType ?? null;
  // Only once the real split says what today is; a failed split's default would name a real but wrong day.
  const training = !!user && !splitPending && !splitFailed && dayType !== null;
  const exercises = read(useQuery({ ...exercisesQueryOptions(userId, dayType ?? 0), enabled: training }));
  const sets = read(useQuery({ ...workoutDayQueryOptions(userId, dayType ?? 0, today), enabled: training }));
  // Cardio decides a cardio-only day. It can exist only once today's session does.
  const sessionId = sets.data?.session?.id ?? null;
  const withCardio = training && sessionId !== null;
  const cardio = read(useQuery({ ...cardioQueryOptions(userId, sessionId), enabled: withCardio }));

  const isPending =
    splitPending || sessions.isPending || weights.isPending || diary.isPending || targets.isPending ||
    goals.isPending || offPending || (training && (exercises.isPending || sets.isPending)) || (withCardio && cardio.isPending);

  // A source has failed only with nothing to show: a failed refetch keeps the last data and still sets isError.
  const weightsFailed = weights.isError && !weights.hasData;
  const workoutError =
    splitFailed ||
    (training &&
      ((exercises.isError && !exercises.data) ||
        (sets.isError && !sets.data) ||
        (withCardio && cardio.isError && !cardio.data)));
  const progress: WorkoutProgress | null =
    training && exercises.data && sets.data && (!withCardio || cardio.data)
      ? workoutProgress(
          exercises.data.map((e) => e.exercise_name),
          sets.data.sets.map((s) => s.exercise_name),
          cardio.data?.length ?? 0,
        )
      : null;

  const top: HomeTop = nextUp({
    weighedInToday: weightsFailed ? null : weights.entries.some((e) => e.date === today),
    isRest: workoutToday === null,
    workout: workoutError || !progress ? null : { finished: progress.finished },
  });

  const logged = sets.data?.sets;
  const list = useMemo(
    () =>
      progress && exercises.data && logged
        ? dayLifts(exercises.data.map((e) => e.exercise_name), logged.map((s) => s.exercise_name)).map((name) => ({
            name,
            sets: logged.filter((s) => s.exercise_name === name),
          }))
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- progress is rebuilt every render; only its presence matters
    [progress === null, exercises.data, logged],
  );

  const weight = useMemo(() => deriveWeightSummary(weights.entries, today), [weights.entries, today]);
  const day = useMemo(() => deriveDay(diary.entries, targets.targets, today), [diary.entries, targets.targets, today]);

  // Which of the week's days still ask for a session: a day off doesn't.
  const planned = useMemo(() => {
    if (splitFailed) return null;
    const trained = home.week.days.flatMap((done, i) => (done ? [shiftISO(mondayOf(today), i)] : []));
    return plannedDays(split, today, timeOff, new Set(trained));
  }, [splitFailed, split, home.week.days, today, timeOff]);

  return {
    isPending,
    top,
    workout: {
      label: workoutToday?.label ?? "Rest day",
      dayType: workoutToday?.dayType ?? null,
      isRest: workoutToday === null,
      progress,
      list,
      isError: workoutError,
    },
    food: {
      day,
      isError: (diary.isError && !diary.hasData) || (targets.isError && !targets.hasData),
      addEntry: diary.addEntry,
    },
    weight: {
      summary: weight,
      goal: goals.data?.find((g) => g.kind === "weight") ?? null,
      isError: weightsFailed,
      saveWeight: weights.saveWeight,
    },
    // The target is the split's: the default's would be a guess.
    week: {
      ...home.week,
      // None planned is no target, not one of 0.
      target: planned?.filter(Boolean).length || null,
      planned,
      // Without the sessions the count would read 0, which is a claim about the week.
      isError: sessions.isError && !sessions.data,
    },
  };
}
