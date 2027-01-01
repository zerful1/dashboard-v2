import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { nutritionApi } from "@/api/nutrition";
import { loadState } from "@/lib/loadState";

export function useTdeeHint(today: string, enabled = true) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["tdeeHint", user?.id ?? "anon", today],
    queryFn: () => nutritionApi.tdee(today),
    enabled: !!user && enabled,
  });
  return { data: query.data, ...loadState(query) };
}
