import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { shiftISO } from "@dashboard/shared";
import { lastFullWeek } from "@/features/insights/format";
import { useDataSummary } from "@/hooks/useDataSummary";
import { useExerciseMuscles } from "@/hooks/useExerciseMuscles";
import { useExerciseNotes } from "@/hooks/useExerciseNotes";
import { useHistoryExerciseNames } from "@/hooks/useExerciseStats";
import { useFoodDays } from "@/hooks/useFoodDays";
import { useProjections } from "@/hooks/useGoals";
import { useHabits } from "@/hooks/useHabits";
import { useHomeDay } from "@/hooks/useHomeDay";
import { useRecords, useWeeklyReview } from "@/hooks/useInsights";
import { useLastLogged } from "@/hooks/useLastLogged";
import { useLastTimes } from "@/hooks/useLastTimes";
import { useLiftProgress } from "@/hooks/useLiftStats";
import { useSetCounts } from "@/hooks/useSetCounts";
import { useToday } from "@/hooks/useToday";
import { profileQuery } from "@/lib/profileQuery";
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
  useLastLogged();
  useDataSummary();
  useHistoryExerciseNames();
  useLiftProgress(today);
  useSetCounts(today);
  useExerciseMuscles();
  useHabits();
  useQuery(profileQuery);
  return null;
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
