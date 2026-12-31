import { useEffect, useState } from "react";
import { shiftISO } from "@dashboard/shared";
import { lastFullWeek } from "@/features/insights/format";
import { useDataSummary } from "@/hooks/useDataSummary";
import { useExercises } from "@/hooks/useExercises";
import { useExerciseMuscles } from "@/hooks/useExerciseMuscles";
import { useExerciseNotes } from "@/hooks/useExerciseNotes";
import { useHistoryExerciseNames } from "@/hooks/useExerciseStats";
import { useFoodDays } from "@/hooks/useFoodDays";
import { useProjections } from "@/hooks/useGoals";
import { useGymDay } from "@/hooks/useGymDay";
import { useHabits } from "@/hooks/useHabits";
import { useHomeDay } from "@/hooks/useHomeDay";
import { useRecords, useWeeklyReview } from "@/hooks/useInsights";
import { useLastTimes } from "@/hooks/useLastTimes";
import { useLiftProgress } from "@/hooks/useLiftStats";
import { useProfile } from "@/hooks/useProfile";
import { useSetCounts } from "@/hooks/useSetCounts";
import { useSplit } from "@/hooks/useSplit";
import { useToday } from "@/hooks/useToday";
import { useTrainingGrid } from "@/hooks/useTrainingGrid";
import { useWorkoutDay } from "@/hooks/useWorkoutDay";
import { useHistoryDayNames, useWorkoutHistory } from "@/hooks/useWorkoutHistory";
import { useYearDays } from "@/hooks/useYearDays";
import { savesData } from "@/lib/warmCache";

/** How long the open page has the network to itself, and when the asking is over. */
const START_MS = 1500;
const END_MS = 12_000;

/** What each page asks for as it opens, by the same hooks, so the answers land where the pages look. */
function Ask() {
  const today = useToday();
  const { workout } = useHomeDay(today);
  useLastTimes(workout.list.map((e) => e.name), today);
  useFoodDays(shiftISO(today, -6), today, today);
  useWeeklyReview(lastFullWeek(today));
  useRecords();
  useProjections(today);
  useExerciseNotes();
  useDataSummary();
  useHistoryExerciseNames();
  useLiftProgress(today);
  useSetCounts(today);
  useExerciseMuscles();
  useTrainingGrid(today);
  useWorkoutHistory(null);
  useHistoryDayNames();
  useYearDays(today);
  useHabits();
  useProfile();
  return <GymAhead />;
}

/** The list, the sets and last time's figures of one day in Gym. */
function GymDay({ dayType, date }: { dayType: number; date: string }) {
  const { exercises } = useExercises(dayType);
  useWorkoutDay(dayType, date);
  useLastTimes(exercises.map((e) => e.exercise_name), date);
  return null;
}

/** The day Gym will open on. On a rest day that is the one trained last, which Home has no reason to ask for. */
function GymAhead() {
  const { split, isPending, failed } = useSplit();
  const day = useGymDay(split, isPending, useToday());
  return isPending || failed || day.isPending ? null : <GymDay dayType={day.dayType} date={day.date} />;
}

/** Asks once per visit for the other pages' figures, so the first look at a page doesn't fill in after it opens. */
export function DataAhead() {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (savesData()) return;
    const start = setTimeout(() => setAsking(true), START_MS);
    // Left mounted it would refetch all of it on every return to the app.
    const end = setTimeout(() => setAsking(false), END_MS);
    return () => {
      clearTimeout(start);
      clearTimeout(end);
    };
  }, []);
  return asking ? <Ask /> : null;
}
