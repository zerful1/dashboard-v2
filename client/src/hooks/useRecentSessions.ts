import { queryOptions, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { loadState } from "@/lib/loadState";

/** The newest sessions, enough for the week so far. Home and Gym both read today's workout from them, or they would name two. */
export function recentSessionsQueryOptions(userId: string | undefined) {
  return queryOptions({
    queryKey: ["recentSessions", userId ?? "anon"],
    queryFn: () => gymApi.getSessions({ limit: 20 }),
    enabled: !!userId,
  });
}

export function useRecentSessions() {
  const { user } = useAuth();
  const query = useQuery(recentSessionsQueryOptions(user?.id));
  return { sessions: query.data, ...loadState(query) };
}
