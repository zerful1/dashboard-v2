import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Exercise } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi } from "@/api/gym";
import { announce } from "@/lib/announce";
import { loadState } from "@/lib/loadState";
import { lastToSettle, showAtOnce } from "@/lib/showAtOnce";
import { offerUndo } from "@/lib/undoToast";
import { inOrderOf } from "@/lib/inOrderOf";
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

/** Every write to a day's list of exercises. */
const LIST_WRITE = ["exerciseWrite"] as const;

export function useExercises(dayType: number) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = exercisesKey(userId, dayType);

  const query = useQuery({ ...exercisesQueryOptions(userId, dayType), enabled: !!user });

  // Every day's list, as the page may be on another day by the time a write settles, and the names of them all.
  const readLists = () => {
    if (!lastToSettle(qc, LIST_WRITE)) return;
    void qc.invalidateQueries({ queryKey: ["exercises"] });
    void qc.invalidateQueries({ queryKey: ["exerciseNames"] });
  };

  const addExercise = useMutation({
    mutationKey: LIST_WRITE,
    mutationFn: (name: string) => gymApi.addExercise(dayType, name),
    onSuccess: (_d, name) => announce(`${name} added`),
    onSettled: readLists,
  });

  // Not optimistic: the server finds the place, which a reorder or a new exercise may have taken.
  const undoDelete = useMutation({
    mutationKey: LIST_WRITE,
    mutationFn: gymApi.undoDeleteExercise,
    onSettled: readLists,
  });

  const deleteExercise = useMutation({
    mutationKey: LIST_WRITE,
    mutationFn: gymApi.deleteExercise,
    onMutate: (id: string) => showAtOnce<Exercise[]>(qc, key, (list) => list.filter((e) => e.id !== id)),
    onSuccess: (_d, id, { before }) => {
      const gone = before?.find((e) => e.id === id);
      if (gone) offerUndo(gone.exercise_name, () => undoDelete.mutateAsync(gone));
    },
    onSettled: (_d, err, _v, shown) => {
      shown?.settled(!err);
      readLists();
    },
  });

  const reorder = useMutation({
    mutationKey: LIST_WRITE,
    // One at a time, in order: two racing saves can land in reverse and leave the server on the older order.
    scope: { id: `reorderExercises:${userId}:${dayType}` },
    mutationFn: (orderedIds: string[]) => gymApi.reorderExercises(dayType, orderedIds),
    // A visibly lagging reorder reads as a failed tap.
    onMutate: (orderedIds: string[]) => showAtOnce<Exercise[]>(qc, key, (list) => inOrderOf(orderedIds, list)),
    onSettled: (_d, err, _v, shown) => {
      shown?.settled(!err);
      readLists();
    },
  });

  const renameExercise = useMutation({
    mutationKey: LIST_WRITE,
    mutationFn: ({ oldName, newName }: { oldName: string; newName: string }) =>
      gymApi.renameExercise(oldName, dayType, newName),
    onSuccess: (_d, { newName }) => announce(`Renamed to ${newName}`),
    // A rename rewrites exercise_name on every historical set, so the exercises tree and set readers refetch.
    onSettled: () => {
      readLists();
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
