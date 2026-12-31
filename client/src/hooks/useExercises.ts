import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Exercise } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { announce } from "@/lib/announce";
import { loadState } from "@/lib/loadState";
import { offerUndo } from "@/lib/undoToast";
import { invalidateSessionReaders } from "./invalidate";

export const exercisesKey = (userId: string, dayType: number) =>
  ["exercises", userId, dayType] as const;

/** The day's template query, shared by useExercises and Home so both read one cache entry. */
export function exercisesQueryOptions(userId: string, dayType: number) {
  return queryOptions({
    queryKey: exercisesKey(userId, dayType),
    queryFn: () => gymApi.listExercises(dayType),
  });
}

export function useExercises(dayType: number) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = exercisesKey(userId, dayType);

  const query = useQuery({ ...exercisesQueryOptions(userId, dayType), enabled: !!user });

  const addExercise = useMutation({
    mutationFn: (name: string) => gymApi.addExercise(dayType, name),
    onSuccess: (_d, name) => announce(`${name} added`),
    // Every day's list: the page may be on another day by the time this settles.
    onSettled: () => void qc.invalidateQueries({ queryKey: ["exercises"] }),
  });

  // Not optimistic: the server finds the place, which a reorder or a new exercise may have taken.
  const undoDelete = useMutation({
    mutationFn: gymApi.undoDeleteExercise,
    // Every day's list: the page may be on another day by now.
    onSettled: () => void qc.invalidateQueries({ queryKey: ["exercises"] }),
  });

  const deleteExercise = useMutation({
    mutationFn: gymApi.deleteExercise,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Exercise[]>(key) ?? [];
      qc.setQueryData(
        key,
        previous.filter((e) => e.id !== id),
      );
      return { key, previous };
    },
    onSuccess: (_d, id, ctx) => {
      const gone = ctx.previous.find((e) => e.id === id);
      if (gone) offerUndo(gone.exercise_name, () => undoDelete.mutateAsync(gone));
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ["exercises"] }),
  });

  const reorderKey = ["reorderExercises", userId, dayType];
  const reorder = useMutation({
    mutationKey: reorderKey,
    // One at a time, in order: two racing saves can land in reverse and leave the server on the older order.
    scope: { id: reorderKey.join(":") },
    mutationFn: (orderedIds: string[]) => gymApi.reorderExercises(dayType, orderedIds),
    onMutate: async (orderedIds: string[]) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Exercise[]>(key) ?? [];
      // Reflect the order at once: a visibly lagging reorder reads as a failed tap.
      const byId = new Map(previous.map((e) => [e.id, e]));
      qc.setQueryData(
        key,
        orderedIds.map((id) => byId.get(id)).filter(Boolean),
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    // Only the last move refetches: an earlier refetch reads the server before later moves land.
    onSettled: () => {
      if (qc.isMutating({ mutationKey: reorderKey }) === 1) void qc.invalidateQueries({ queryKey: key });
    },
  });

  const renameExercise = useMutation({
    mutationFn: ({ oldName, newName }: { oldName: string; newName: string }) =>
      gymApi.renameExercise(oldName, dayType, newName),
    onSuccess: (_d, { newName }) => announce(`Renamed to ${newName}`),
    // A rename rewrites exercise_name on every historical set, so the exercises tree and set readers refetch.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["exercises"] });
      void qc.invalidateQueries({ queryKey: ["exerciseNames"] });
      // Machine notes, muscle choices and lift goals move with the rename on the server.
      void qc.invalidateQueries({ queryKey: ["exerciseNotes"] });
      void qc.invalidateQueries({ queryKey: ["exerciseMuscles"] });
      void qc.invalidateQueries({ queryKey: ["goals"] });
      invalidateSessionReaders(qc);
    },
  });

  return {
    exercises: query.data ?? [],
    ...loadState(query),
    refetch: query.refetch,
    addExercise,
    deleteExercise,
    reorder,
    renameExercise,
  };
}
