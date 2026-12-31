import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CardioEntry, WorkoutSession } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi, type CardioInput } from "@/api/gym";
import { announce } from "@/lib/announce";
import { offerUndo } from "@/lib/undoToast";
import { invalidateSessionReaders } from "./invalidate";
import { useResend } from "./useResend";
import { workoutDayKey, workoutDayQueryOptions, type WorkoutDay } from "./useWorkoutDay";

/** One day's cardio, out of the same answer as its sets. */
export function useCardio(dayType: number, date: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = workoutDayKey(userId, dayType, date);
  const day = useQuery({ ...workoutDayQueryOptions(userId, dayType, date), enabled: !!user });

  // Adding the first entry makes the session and deleting the last takes it away, so every reader of sessions asks again.
  const onSettled = () => invalidateSessionReaders(qc);

  const resend = useResend();
  const addCardio = useMutation({
    mutationFn: (fields: CardioInput) => resend([date, dayType, fields], (id) => gymApi.addCardio(date, dayType, { ...fields, id })),
    onSuccess: (_d, { exercise }) => announce(`${exercise} logged`),
    onSettled,
  });

  const updateCardio = useMutation({
    mutationFn: ({ id, fields }: { id: string; fields: CardioInput }) => gymApi.updateCardio(id, fields),
    onSuccess: (_d, { fields }) => announce(`${fields.exercise} saved`),
    onSettled,
  });

  const undoDelete = useMutation({
    mutationFn: ({ session, entry }: { session: WorkoutSession; entry: CardioEntry }) =>
      gymApi.undoDeleteCardio(session, entry),
    onSettled,
  });

  const deleteCardio = useMutation({
    mutationFn: gymApi.deleteCardio,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<WorkoutDay>(key);
      if (previous) qc.setQueryData<WorkoutDay>(key, { ...previous, cardio: previous.cardio.filter((e) => e.id !== id) });
      return { key, previous };
    },
    onSuccess: (_d, id, { previous }) => {
      const entry = previous?.cardio.find((e) => e.id === id);
      const session = previous?.session;
      if (entry && session) offerUndo(entry.exercise, () => undoDelete.mutateAsync({ session, entry }));
    },
    onError: (_e, _v, ctx) => {
      // The key it was deleted under: the page may be on another day by now.
      if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
    },
    onSettled,
  });

  return { entries: day.data?.cardio ?? [], addCardio, updateCardio, deleteCardio };
}
