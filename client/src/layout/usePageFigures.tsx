import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { IsRestoringProvider, useIsRestoring } from "@tanstack/react-query";
import { lastFullWeek } from "@/features/insights/format";
import { useHomeDay } from "@/hooks/useHomeDay";
import { useHabits } from "@/hooks/useHabits";
import { useWeeklyReview } from "@/hooks/useInsights";
import { useToday } from "@/hooks/useToday";
import { kg1, n0 } from "@/lib/number";

/** What a page has to say on the map: a figure and the word that goes with it. */
export interface PageFigure {
  value: string;
  word: string;
}
type Figures = Partial<Record<string, PageFigure>>;

const FiguresContext = createContext<Figures>({});
export const usePageFigures = () => useContext(FiguresContext);

/** How long the open page has the network to itself. */
const WAIT_MS = 1200;

function Read({ children }: { children: ReactNode }) {
  const today = useToday();
  const home = useHomeDay(today);
  const { habits } = useHabits();
  const review = useWeeklyReview(lastFullWeek(today)).data;

  const figures = useMemo<Figures>(() => {
    const out: Figures = {};
    const { workout, weight, food, week } = home;
    // Food is the top slot's last resort: with none to show nothing is known to be next, and with the day's eaten nothing is.
    const eaten = home.top === "food" && food.day.left !== null && food.day.left <= 0;
    if (!home.isPending && eaten && !week.isError) {
      out["/"] = { value: week.target === null ? String(week.logged) : `${week.logged} of ${week.target}`, word: "this week" };
    } else if (!home.isPending && !(home.top === "food" && food.isError)) out["/"] = { value: { "weigh-in": "Weigh-in", workout: workout.label, food: "Food" }[home.top], word: "next" };
    if (!workout.isError && workout.progress && workout.progress.total > 0) {
      out["/gym"] = { value: `${workout.progress.done} / ${workout.progress.total}`, word: workout.label };
    } else if (!home.isPending && !workout.isError && workout.isRest) out["/gym"] = { value: "Rest", word: "day" };
    if (weight.summary.average7 !== null) out["/weight"] = { value: kg1(weight.summary.average7), word: "kg" };
    if (!home.isPending && !food.isError) {
      const { left, kcal } = food.day;
      out["/nutrition"] =
        left === null
          ? { value: n0(kcal), word: "kcal eaten" }
          : { value: n0(Math.abs(left)), word: left < 0 ? "kcal over" : "kcal left" };
    }
    if (review) out["/insights"] = { value: review.trainingTarget ? `${review.current.training.days} of ${review.trainingTarget}` : String(review.current.training.days), word: "last week" };
    if (habits.length > 0) out["/habits"] = { value: `${habits.filter((h) => h.recent.includes(today)).length} of ${habits.length}`, word: "today" };
    return out;
  }, [home, habits, review, today]);

  return <FiguresContext.Provider value={figures}>{children}</FiguresContext.Provider>;
}

/** Shows saved figures at once, and fetches the rest only while they are on show and the open page has had time to draw. */
export function PageFigures({ wanted, children }: { wanted: boolean; children: ReactNode }) {
  const restoring = useIsRestoring();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    // "Restoring" is TanStack's word for "read the cache, ask for nothing yet". The page inside keeps the real answer.
    <IsRestoringProvider value={restoring || !waited || !wanted}>
      <Read>
        <IsRestoringProvider value={restoring}>{children}</IsRestoringProvider>
      </Read>
    </IsRestoringProvider>
  );
}
