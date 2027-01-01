import { queryOptions, useQuery } from "@tanstack/react-query";
import type { LastTime } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { loadState } from "@/lib/loadState";

const NONE: ReadonlyMap<string, LastTime> = new Map();
/** Saved as a plain object, which a cache can keep, and read as a Map. */
const mapped = (byName: Record<string, LastTime>): ReadonlyMap<string, LastTime> => new Map(Object.entries(byName));

/** Last time per exercise: the newest session before `before` that has it, on any day; sorted for a stable key. */
export function lastTimesQueryOptions(userId: string, names: string[], before: string) {
  const sorted = [...names].sort();
  return queryOptions({
    queryKey: ["lastTimes", userId, before, ...sorted] as const,
    queryFn: () => gymApi.lastTimes(sorted, before),
    staleTime: 5 * 60 * 1000,
  });
}

/** Last time by name. While `unknown`, on its way or failed, a name that isn't there is no sign of a first time. */
export function useLastTimes(names: string[], before: string) {
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const enabled = !!user && names.length > 0;
  const query = useQuery({
    ...lastTimesQueryOptions(userId, names, before),
    enabled,
    select: mapped,
    // A lift joined or left the list: the others keep their figures while the new list is asked about.
    placeholderData: (old, was) => (was?.queryKey[1] === userId && was.queryKey[2] === before ? old : undefined),
  });
  return {
    byName: query.data ?? NONE,
    unknown: enabled && (query.data === undefined || query.isPlaceholderData),
    /** Nothing to show yet, and an answer on its way. */
    isPending: enabled && loadState(query).isPending,
    failed: query.data === undefined && loadState(query).isError,
  };
}
