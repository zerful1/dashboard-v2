import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { gridSince, shiftISO, trainingGrid, type SessionSummary, type TrainingGrid } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { useTimeOff } from "@/hooks/useTimeOff";
import { loadState } from "@/lib/loadState";
import { newestCached } from "@/lib/newestCached";

interface GridSessions {
  sessions: SessionSummary[];
  /** The first session ever, when these go back to it. */
  first: string | null;
}

/** The sessions in the 84 days ending today; 100 is the endpoint's cap. */
async function gridSessions(since: string): Promise<GridSessions> {
  const sessions = await gymApi.getSessions({ since, limit: 100 });
  const oldest = sessions.at(-1)?.date;
  // Someone who trained in the grid's first week isn't new, or only by days. Otherwise ask if anything came before these.
  if (!oldest || oldest <= shiftISO(since, 6)) return { sessions, first: null };
  const [earlier] = await gymApi.getSessions({ limit: 1, offset: sessions.length });
  return { sessions, first: earlier ? null : oldest };
}

/** History's 12-week grid. */
export function useTrainingGrid(today: string): { grid: TrainingGrid<SessionSummary> | null; isPending: boolean } {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const since = gridSince(today);
  const query = useQuery({
    queryKey: ["trainingGrid", userId, since],
    queryFn: () => gridSessions(since),
    enabled: !!user,
    // Keyed by the first day, which moves daily: offline, yesterday's sessions stand in.
    placeholderData: () => newestCached<GridSessions>(qc, ["trainingGrid", userId]),
  });
  const { timeOff, isPending: offPending } = useTimeOff();
  const grid = useMemo(() => (query.data ? trainingGrid(query.data.sessions, today, timeOff, query.data.first) : null), [query.data, today, timeOff]);
  return { grid, isPending: loadState(query).isPending || offPending };
}
