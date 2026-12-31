import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { weightApi, type WeightInput } from "@/api/weight";
import { announce } from "@/lib/announce";
import { loadState } from "@/lib/loadState";
import { lastToSettle, showAtOnce } from "@/lib/showAtOnce";
import { offerUndo } from "@/lib/undoToast";
import { invalidateInsightsReaders } from "./invalidate";
import type { BodyWeightEntry } from "@dashboard/shared";

/** The cache key carries the user id, so no entry another user could read exists even if a clear misfires. */
export const weightKey = (userId: string) => ["weight", userId] as const;

const WEIGHT_WRITE = ["weightWrite"] as const;

export function useWeights() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const key = weightKey(user?.id ?? "anon");

  const query = useQuery({
    queryKey: key,
    queryFn: weightApi.list,
    enabled: !!user,
  });

  const refetchReaders = () => {
    if (!lastToSettle(qc, WEIGHT_WRITE)) return;
    void qc.invalidateQueries({ queryKey: key });
    invalidateInsightsReaders(qc);
    // A weigh-in moves the adaptive TDEE estimate, and the first one is the start of a weight goal set before it.
    void qc.invalidateQueries({ queryKey: ["tdeeHint"] });
    void qc.invalidateQueries({ queryKey: ["goals"] });
  };

  const saveWeight = useMutation({
    mutationKey: WEIGHT_WRITE,
    mutationFn: weightApi.save,
    onMutate: (input: WeightInput) => {
      const created_at = new Date().toISOString();
      return showAtOnce<BodyWeightEntry[]>(qc, key, (list) => {
        const was = list.find((e) => e.date === input.date);
        const optimistic: BodyWeightEntry = {
          id: was?.id ?? `optimistic-${input.date}`,
          user_id: user?.id ?? "",
          date: input.date,
          weight_kg: input.weight_kg,
          notes: (input.notes === undefined ? was?.notes : input.notes) ?? null,
          created_at,
        };
        // POST upserts on (user_id, date): filter the day out, or it briefly shows two rows.
        return [optimistic, ...list.filter((e) => e !== was)].sort((a, b) => b.date.localeCompare(a.date));
      });
    },
    // The box it was typed in goes, and the figure that takes its place is silent.
    onSuccess: (entry) => announce(`Logged ${entry.weight_kg} kg`),
    onSettled: (_d, err, _v, shown) => {
      shown?.settled(!err);
      refetchReaders();
    },
  });

  // Not optimistic: the server may refuse, since the day may have a new weigh-in by now.
  const undoDelete = useMutation({ mutationKey: WEIGHT_WRITE, mutationFn: weightApi.undoRemove, onSettled: refetchReaders });

  const deleteWeight = useMutation({
    mutationKey: WEIGHT_WRITE,
    mutationFn: weightApi.remove,
    onMutate: (id: string) => showAtOnce<BodyWeightEntry[]>(qc, key, (list) => list.filter((e) => e.id !== id)),
    onSuccess: (_d, id, { before }) => {
      const gone = before?.find((e) => e.id === id);
      if (gone) offerUndo("Weigh-in", () => undoDelete.mutateAsync(gone));
    },
    onSettled: (_d, err, _v, shown) => {
      shown?.settled(!err);
      refetchReaders();
    },
  });

  return {
    entries: query.data ?? [],
    // For derived values: a disabled query reports isLoading false, so gate on isPending. See useHomeDay.
    ...loadState(query),
    hasData: query.data !== undefined,
    saveWeight,
    deleteWeight,
  };
}
