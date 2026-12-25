import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { monthPeaks, type YearDays } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { api } from "@/lib/api";
import { loadState } from "@/lib/loadState";
import { newestCached } from "@/lib/newestCached";
import { useRecords } from "@/hooks/useInsights";
import { useTimeOff } from "@/hooks/useTimeOff";
import { useWeights } from "@/hooks/useWeights";
import { yearMap, yearStart } from "@/features/year/yearMap";

const NO_DAYS: YearDays = { sessions: [], food: [], habits: [] };

/** Everything the map diary draws and reads out. */
export function useYear(today: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const from = yearStart(today);
  const query = useQuery({
    queryKey: ["yearDays", userId, from, today],
    queryFn: () => api<YearDays>(`/api/year?from=${from}&to=${today}`),
    enabled: !!user,
    // Keyed by today: offline on a new day, yesterday's answer stands in.
    placeholderData: () => newestCached<YearDays>(qc, ["yearDays", userId]),
  });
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
