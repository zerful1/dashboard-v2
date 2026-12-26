import { useMemo } from "react";
import { monthPeaks, type YearDays } from "@dashboard/shared";
import { loadState } from "@/lib/loadState";
import { useRecords } from "@/hooks/useInsights";
import { useTimeOff } from "@/hooks/useTimeOff";
import { useWeights } from "@/hooks/useWeights";
import { useYearDays } from "@/hooks/useYearDays";
import { yearMap } from "@/features/year/yearMap";

const NO_DAYS: YearDays = { sessions: [], food: [], habits: [] };

/** Everything the map diary draws and reads out. */
export function useYear(today: string) {
  const query = useYearDays(today);
  const weights = useWeights();
  const { entries } = weights;
  const records = useRecords();
  const { timeOff, isPending: offPending } = useTimeOff();
  const year = loadState(query);
  const days = query.data ?? NO_DAYS;
  const peaks = useMemo(() => monthPeaks(records.data ?? []), [records.data]);
  const map = useMemo(() => yearMap({ weights: entries, sessions: days.sessions, peaks, timeOff, today }), [entries, days.sessions, peaks, timeOff, today]);
  return {
    map,
    days,
    weights: entries,
    timeOff,
    // The land waits for all it is drawn from, but not for a signal that may never come.
    isPending: weights.isPending || offPending || year.isPending || loadState(records).isPending,
    // Nor does it draw without the weigh-ins: that is an account that has none.
    failed: (year.isError && !query.data) || (weights.isError && !weights.hasData),
  };
}
