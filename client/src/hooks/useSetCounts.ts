import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shiftISO, type SetCounts } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { loadState } from "@/lib/loadState";
import { newestCached } from "@/lib/newestCached";

/** How far back the muscle map looks. */
export const COUNTED_WEEKS = 12;

/** Each day's sets per exercise over those weeks, the last of them ending `today`. */
export function useSetCounts(today: string): { counts: SetCounts | undefined; isPending: boolean; isError: boolean } {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const newest = () => newestCached<SetCounts>(qc, ["setCounts", userId]);
  const query = useQuery({
    queryKey: ["setCounts", userId, today],
    queryFn: () => gymApi.setCounts(shiftISO(today, 1 - COUNTED_WEEKS * 7)),
    enabled: !!user,
    // Keyed by day: offline on a new day, yesterday's counts stand in.
    placeholderData: newest,
    // The map says so itself when it fails.
    meta: { errorToast: false },
  });
  // Online with no internet, the fetch fails rather than pauses, and a placeholder is only for the wait.
  return { counts: query.data ?? (query.isError ? newest() : undefined), ...loadState(query) };
}
