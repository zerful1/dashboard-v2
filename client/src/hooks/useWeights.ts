import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { weightApi, type WeightInput } from "@/api/weight";
import { announce } from "@/lib/announce";
import { loadState } from "@/lib/loadState";
import { offerUndo } from "@/lib/undoToast";
import { invalidateInsightsReaders } from "./invalidate";
import type { BodyWeightEntry } from "@dashboard/shared";

/** The cache key carries the user id, so no entry another user could read exists even if a clear misfires. */
export const weightKey = (userId: string) => ["weight", userId] as const;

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
    void qc.invalidateQueries({ queryKey: key });
    invalidateInsightsReaders(qc);
    // A weigh-in moves the adaptive TDEE estimate, and the first one is the start of a weight goal set before it.
    void qc.invalidateQueries({ queryKey: ["tdeeHint"] });
    void qc.invalidateQueries({ queryKey: ["goals"] });
  };

  const saveWeight = useMutation({
    mutationFn: weightApi.save,
    onMutate: async (input: WeightInput) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<BodyWeightEntry[]>(key) ?? [];

      // POST upserts on (user_id, date): filter the day out and prepend, or one day briefly shows two rows.
      const was = previous.find((e) => e.date === input.date);
      const optimistic: BodyWeightEntry = {
        id: was?.id ?? `optimistic-${input.date}`,
        user_id: user?.id ?? "",
        date: input.date,
        weight_kg: input.weight_kg,
        notes: (input.notes === undefined ? was?.notes : input.notes) ?? null,
        created_at: new Date().toISOString(),
      };

      qc.setQueryData<BodyWeightEntry[]>(
        key,
        [optimistic, ...previous.filter((e) => e.date !== input.date)].sort((a, b) =>
          b.date.localeCompare(a.date),
        ),
      );

      return { previous };
    },
    // The box it was typed in goes, and the figure that takes its place is silent.
    onSuccess: (entry) => announce(`Logged ${entry.weight_kg} kg`),
    // Roll back only: the global MutationCache handler owns the message, so one failure gives one message.
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    onSettled: refetchReaders,
  });

  // Not optimistic: the server may refuse, since the day may have a new weigh-in by now.
  const undoDelete = useMutation({ mutationFn: weightApi.undoRemove, onSettled: refetchReaders });

  const deleteWeight = useMutation({
    mutationFn: weightApi.remove,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<BodyWeightEntry[]>(key) ?? [];
      qc.setQueryData<BodyWeightEntry[]>(
        key,
        previous.filter((e) => e.id !== id),
      );
      return { previous };
    },
    onSuccess: (_d, id, ctx) => {
      const gone = ctx.previous.find((e) => e.id === id);
      if (gone) offerUndo("Weigh-in", () => undoDelete.mutateAsync(gone));
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    onSettled: refetchReaders,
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
