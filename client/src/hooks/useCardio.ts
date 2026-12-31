import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CardioEntry, WorkoutSession } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi, type CardioInput } from "@/api/gym";
import { announce } from "@/lib/announce";
import { lastToSettle, showAtOnce } from "@/lib/showAtOnce";
import { offerUndo } from "@/lib/undoToast";
import { invalidateSessionReaders } from "./invalidate";
import { useResend } from "./useResend";
import { SESSION_WRITE, workoutDayKey, workoutDayQueryOptions, type WorkoutDay } from "./useWorkoutDay";

/** One day's cardio, out of the same answer as its sets. */
export function useCardio(dayType: number, date: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = workoutDayKey(userId, dayType, date);
  const day = useQuery({ ...workoutDayQueryOptions(userId, dayType, date), enabled: !!user });

  // Adding the first entry makes the session and deleting the last takes it away, so every reader of sessions asks again.
  const onSettled = () => lastToSettle(qc, SESSION_WRITE) && invalidateSessionReaders(qc);

  const resend = useResend();
  const addCardio = useMutation({
    mutationKey: SESSION_WRITE,
    mutationFn: (fields: CardioInput) => resend([date, dayType, fields], (id) => gymApi.addCardio(date, dayType, { ...fields, id })),
    onSuccess: (_d, { exercise }) => announce(`${exercise} logged`),
    onSettled,
  });

  const updateCardio = useMutation({
    mutationKey: SESSION_WRITE,
    mutationFn: ({ id, fields }: { id: string; fields: CardioInput }) => gymApi.updateCardio(id, fields),
    onSuccess: (_d, { fields }) => announce(`${fields.exercise} saved`),
    onSettled,
  });

  const undoDelete = useMutation({
    mutationKey: SESSION_WRITE,
    mutationFn: ({ session, entry }: { session: WorkoutSession; entry: CardioEntry }) =>
      gymApi.undoDeleteCardio(session, entry),
    onSettled,
  });

  const deleteCardio = useMutation({
    mutationKey: SESSION_WRITE,
    mutationFn: gymApi.deleteCardio,
    onMutate: (id: string) => showAtOnce<WorkoutDay>(qc, key, (d) => ({ ...d, cardio: d.cardio.filter((e) => e.id !== id) })),
    onSuccess: (_d, id, { before }) => {
      const entry = before?.cardio.find((e) => e.id === id);
      const session = before?.session;
      if (entry && session) offerUndo(entry.exercise, () => undoDelete.mutateAsync({ session, entry }));
    },
    onSettled: (_d, err, _v, shown) => {
      shown?.settled(!err);
      onSettled();
    },
  });

  return { entries: day.data?.cardio ?? [], addCardio, updateCardio, deleteCardio };
}
