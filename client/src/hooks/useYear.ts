import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { monthPeaks, type YearDays } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { api } from "@/lib/api";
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
    meta: { errorToast: false },
  });
  const { entries, isPending: weightsPending } = useWeights();
  const records = useRecords();
  const { timeOff, isPending: offPending } = useTimeOff();
  const days = query.data ?? NO_DAYS;
  const peaks = useMemo(() => monthPeaks(records.data ?? []), [records.data]);
  const map = useMemo(() => yearMap({ weights: entries, sessions: days.sessions, peaks, timeOff, today }), [entries, days.sessions, peaks, timeOff, today]);
  return {
    map,
    days,
    weights: entries,
    timeOff,
    // The land waits for all it is drawn from, but not for a signal that may never come.
    isPending: weightsPending || offPending || [query, records].some((q) => q.isPending && q.fetchStatus !== "paused"),
    failed: query.data === undefined && (query.isError || query.fetchStatus === "paused"),
  };
}
