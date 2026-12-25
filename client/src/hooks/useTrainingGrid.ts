import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { gridSince, trainingGrid, type SessionSummary, type TrainingGrid } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { useTimeOff } from "@/hooks/useTimeOff";
import { loadState } from "@/lib/loadState";
import { newestCached } from "@/lib/newestCached";

/** History's 12-week grid: sessions in the 84 days ending today; 100 is the endpoint's cap. */
export function useTrainingGrid(today: string): { grid: TrainingGrid<SessionSummary> | null; isPending: boolean } {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const since = gridSince(today);
  const query = useQuery({
    queryKey: ["trainingGrid", userId, since],
    queryFn: () => gymApi.getSessions({ since, limit: 100 }),
    enabled: !!user,
    // Keyed by the first day, which moves daily: offline, yesterday's sessions stand in.
    placeholderData: () => newestCached<SessionSummary[]>(qc, ["trainingGrid", userId]),
  });
  const { timeOff, isPending: offPending } = useTimeOff();
  const grid = useMemo(() => (query.data ? trainingGrid(query.data, today, timeOff) : null), [query.data, today, timeOff]);
  return { grid, isPending: loadState(query).isPending || offPending };
}
