import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CardioEntry, WorkoutSession } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi, type CardioInput } from "@/api/gym";
import { loadState } from "@/lib/loadState";
import { offerUndo } from "@/lib/undoToast";
import { invalidateSessionReaders } from "./invalidate";
import { workoutDayKey } from "./useWorkoutDay";

/** One session's cardio, shared by the Gym page and Home. */
export function cardioQueryOptions(userId: string, sessionId: string | null) {
  return queryOptions({
    queryKey: ["cardio", userId, sessionId] as const,
    queryFn: () => gymApi.listCardio(sessionId!),
  });
}

export function useCardio(sessionId: string | null, date: string, dayType: number) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = cardioQueryOptions(userId, sessionId).queryKey;

  const query = useQuery({
    ...cardioQueryOptions(userId, sessionId),
    // No session means no cardio yet — do not fetch with a null id.
    enabled: !!user && !!sessionId,
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["cardio"] });
    // Adding cardio can create the session, so everything that reads sessions must refetch, not just workoutDay.
    invalidateSessionReaders(qc);
  };

  const addCardio = useMutation({
    mutationFn: (fields: CardioInput) => gymApi.addCardio(date, dayType, fields),
    onSettled: invalidate,
  });

  const updateCardio = useMutation({
    mutationFn: ({ id, fields }: { id: string; fields: CardioInput }) =>
      gymApi.updateCardio(id, fields),
    onSettled: invalidate,
  });

  const undoDelete = useMutation({
    mutationFn: ({ session, entry }: { session: WorkoutSession; entry: CardioEntry }) =>
      gymApi.undoDeleteCardio(session, entry),
    onSettled: invalidate,
  });

  const deleteCardio = useMutation({
    mutationFn: gymApi.deleteCardio,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<CardioEntry[]>(key) ?? [];
      qc.setQueryData(
        key,
        previous.filter((e) => e.id !== id),
      );
      // Read now: the last entry takes its session with it, and the refetch after forgets its name.
      const session = qc.getQueryData<{ session: WorkoutSession | null }>(workoutDayKey(userId, dayType, date))?.session;
      return { key, previous, session };
    },
    onSuccess: (_d, id, { previous, session }) => {
      const entry = previous.find((e) => e.id === id);
      if (entry && session) offerUndo(entry.exercise, () => undoDelete.mutate({ session, entry }));
    },
    onError: (_e, _v, ctx) => {
      // The key it was deleted under: the page may be on another day by now.
      if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
    },
    onSettled: invalidate,
  });

  return {
    entries: query.data ?? [],
    // Failed with nothing to show, which is not a day without any.
    failed: query.data === undefined && loadState(query).isError,
    refetch: query.refetch,
    addCardio,
    updateCardio,
    deleteCardio,
  };
}
