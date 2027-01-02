import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { nutritionApi } from "@/api/nutrition";
import { announce } from "@/lib/announce";
import { loadState } from "@/lib/loadState";
import { showAtOnce } from "@/lib/showAtOnce";
import type { NutritionTarget, TargetInput } from "@dashboard/shared";

export const targetsKey = (userId: string) => ["targets", userId] as const;

export function useTargets() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = targetsKey(userId);

  const query = useQuery({
    queryKey: key,
    queryFn: nutritionApi.targets,
    enabled: !!user,
  });

  const addTarget = useMutation({
    mutationFn: nutritionApi.addTarget,
    onMutate: (input: TargetInput) => {
      const optimistic: NutritionTarget = {
        ...input, id: `optimistic-${Date.now()}`, user_id: userId, created_at: new Date().toISOString(),
      };
      return showAtOnce<NutritionTarget[]>(qc, key, (list) => [optimistic, ...list]);
    },
    onSuccess: () => announce("Targets saved"),
    onSettled: (_d, err, _v, shown) => {
      shown?.settled(!err);
      void qc.invalidateQueries({ queryKey: ["targets"] });
    },
  });

  return {
    targets: query.data ?? [],
    ...loadState(query),
    hasData: query.data !== undefined,
    refetch: query.refetch,
    addTarget,
  };
}
