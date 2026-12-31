import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_SPLIT, type SplitConfig } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { announce } from "@/lib/announce";
import { loadState } from "@/lib/loadState";

export const splitKey = (userId: string) => ["split", userId] as const;

export function useSplit() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const key = splitKey(user?.id ?? "anon");

  const query = useQuery({
    queryKey: key,
    queryFn: gymApi.getSplit,
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });

  const saveSplit = useMutation({
    mutationFn: gymApi.saveSplit,
    onMutate: async (config: SplitConfig) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<SplitConfig>(key);
      qc.setQueryData(key, config);
      return { previous };
    },
    onSuccess: () => announce("Split saved"),
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      // The weekly review's training target is counted from the split.
      void qc.invalidateQueries({ queryKey: ["insightsReview"] });
    },
  });

  const { isPending, isError } = loadState(query);
  // `split` is never undefined, so callers need isPending (not isLoading) and `failed` to tell it from a default.
  return {
    split: query.data ?? DEFAULT_SPLIT,
    isPending,
    failed: isError && query.data === undefined,
    refetch: query.refetch,
    saveSplit,
  };
}
