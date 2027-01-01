import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { loadState } from "@/lib/loadState";

export function useSessionDetail(sessionId: string | null) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["sessionDetail", user?.id ?? "anon", sessionId],
    queryFn: () => gymApi.sessionDetail(sessionId!),
    enabled: !!user && !!sessionId,
    staleTime: 60_000,
  });
  return { data: query.data, refetch: query.refetch, ...loadState(query) };
}
