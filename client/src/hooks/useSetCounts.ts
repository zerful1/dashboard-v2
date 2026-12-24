import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shiftISO, type SetCounts } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { loadState } from "@/lib/loadState";
import { newestCached } from "@/lib/newestCached";

/** Each day's sets per exercise over the 12 weeks ending `today`, for the muscle map. */
export function useSetCounts(today: string): { counts: SetCounts | undefined; isPending: boolean; isError: boolean } {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const query = useQuery({
    queryKey: ["setCounts", userId, today],
    queryFn: () => gymApi.setCounts(shiftISO(today, -83)),
    enabled: !!user,
    // Keyed by day: offline on a new day, yesterday's counts stand in.
    placeholderData: () => newestCached<SetCounts>(qc, ["setCounts", userId]),
    // The map says so itself when it fails.
    meta: { errorToast: false },
  });
  return { counts: query.data, ...loadState(query) };
}
