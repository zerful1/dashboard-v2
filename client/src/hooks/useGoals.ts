import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Goal } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { insightsApi } from "@/api/insights";
import { announce } from "@/lib/announce";
import { loadState } from "@/lib/loadState";
import { offerUndo } from "@/lib/undoToast";

/** The goals query, shared by useGoals, useHomeDay and the Weight page so all read one cache entry. */
export function goalsQueryOptions(userId: string | undefined) {
  return queryOptions({
    queryKey: ["goals", userId ?? "anon"],
    queryFn: insightsApi.goals,
    enabled: !!userId,
  });
}

/** Goals and their writes. Not optimistic: the server records each goal's start. */
export function useGoals() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const query = useQuery(goalsQueryOptions(user?.id));
  const read = () => {
    void qc.invalidateQueries({ queryKey: ["insightsProjections"] });
    return qc.invalidateQueries({ queryKey: ["goals"] });
  };
  // Saved, it stays pending until the list shows it. Failed, it doesn't: offline the list isn't read again until the signal is back.
  const after = <V>(said: (v: V) => string) => ({
    onSuccess: (_d: unknown, v: V) => {
      announce(said(v));
      return read();
    },
    onError: () => void read(),
  });
  const setWeight = useMutation({ mutationFn: insightsApi.setWeightGoal, ...after((kg: number) => `Target weight ${kg} kg`) });
  const addLift = useMutation({
    mutationFn: ({ exercise_name, target_kg }: { exercise_name: string; target_kg: number }) =>
      insightsApi.addLiftGoal(exercise_name, target_kg),
    ...after((v: { exercise_name: string; target_kg: number }) => `${v.exercise_name} goal ${v.target_kg} kg`),
  });
  const undoRemove = useMutation({ mutationFn: insightsApi.undoRemoveGoal, onSettled: read });
  const remove = useMutation({
    mutationFn: ({ id }: Goal) => insightsApi.removeGoal(id),
    onSuccess: (_d: unknown, gone: Goal) => {
      offerUndo(`${gone.exercise_name ?? "Weight"} goal`, () => undoRemove.mutateAsync(gone), { gone: "removed" });
      return read();
    },
    onError: () => void read(),
  });
  return {
    goals: query.data ?? [],
    ...loadState(query),
    hasData: query.data !== undefined,
    refetch: query.refetch,
    setWeight,
    addLift,
    remove,
  };
}

export function useProjections(today: string) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["insightsProjections", user?.id ?? "anon", today],
    queryFn: () => insightsApi.projections(today),
    enabled: !!user,
  });
  return { data: query.data, refetch: query.refetch, ...loadState(query) };
}
