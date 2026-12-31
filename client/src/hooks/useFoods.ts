import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { foodApi, nutritionApi } from "@/api/nutrition";
import { loadState } from "@/lib/loadState";

export function useFoodSearch(q: string) {
  const { user } = useAuth();
  const term = q.trim();
  return useQuery({
    queryKey: ["foodSearch", user?.id ?? "anon", term],
    queryFn: () => foodApi.search(term),
    enabled: !!user && term.length >= 2,
    staleTime: 5 * 60_000,
    // Not worth persisting: one list per pause in typing, never reopened.
    meta: { persist: false },
  });
}

/** Foods logged before that match, for the top of Search. Its own request, so they don't wait for Open Food Facts. */
export function useLoggedFoods(q: string) {
  const { user } = useAuth();
  const term = q.trim();
  return useQuery({
    queryKey: ["recents", user?.id ?? "anon", term],
    queryFn: () => nutritionApi.logged(term),
    enabled: !!user && term.length >= 2,
    meta: { persist: false },
  });
}

export function useRecents() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["recents", user?.id ?? "anon"],
    queryFn: nutritionApi.recents,
    enabled: !!user,
  });
  return { data: query.data, isPending: loadState(query).isPending, refetch: query.refetch };
}
