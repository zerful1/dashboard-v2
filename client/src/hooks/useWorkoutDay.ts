import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { WorkoutSession, WorkoutSet } from "@dashboard/shared";
import { useAuth } from "@/auth/AuthProvider";
import { gymApi, type SetFields } from "@/api/gym";
import { loadState } from "@/lib/loadState";
import { offerUndo } from "@/lib/undoToast";
import { invalidateSessionReaders } from "./invalidate";

export const workoutDayKey = (userId: string, dayType: number, date: string) =>
  ["workoutDay", userId, dayType, date] as const;

/** One (day, date)'s session and its sets, shared with Home; no session yet is a normal state. */
export function workoutDayQueryOptions(userId: string, dayType: number, date: string) {
  return queryOptions({
    queryKey: workoutDayKey(userId, dayType, date),
    queryFn: async (): Promise<{ session: WorkoutSession | null; sets: WorkoutSet[] }> => {
      const s = await gymApi.getSession(date, dayType);
      return s ? { session: s, sets: await gymApi.listSets(s.id) } : { session: null, sets: [] };
    },
  });
}

/** Everything needed to log one (day, date): the session and its sets; last time comes from useLastTimes. */
export function useWorkoutDay(dayType: number, date: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "anon";
  const key = workoutDayKey(userId, dayType, date);

  const session = useQuery({ ...workoutDayQueryOptions(userId, dayType, date), enabled: !!user });

  const logSet = useMutation({
    mutationFn: (input: SetFields) => gymApi.logSet({ ...input, date, day_type: dayType }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<{ session: unknown; sets: WorkoutSet[] }>(key);
      const sets = previous?.sets ?? [];
      const sided = "reps_left" in input;

      // The server upserts on (session_id, exercise_name, set_number), so a repeat REPLACES: don't append.
      const optimistic = {
        id: `optimistic-${input.exercise_name}-${input.set_number}`,
        user_id: userId,
        session_id: "",
        exercise_name: input.exercise_name,
        set_number: input.set_number,
        weight_kg: input.weight_kg,
        // Mirrors the server: a single-sided set counts its lower side.
        reps: sided ? Math.min(input.reps_left, input.reps_right) : input.reps,
        reps_left: sided ? input.reps_left : null,
        reps_right: sided ? input.reps_right : null,
        is_bodyweight: input.is_bodyweight,
      } as WorkoutSet;

      qc.setQueryData(key, {
        session: previous?.session ?? null,
        sets: [
          ...sets.filter(
            (s) => !(s.exercise_name === input.exercise_name && s.set_number === input.set_number),
          ),
          optimistic,
        ].sort(
          (a, b) => a.exercise_name.localeCompare(b.exercise_name) || a.set_number - b.set_number,
        ),
      });
      // The key goes too: a write still in flight runs the newest render's callbacks, maybe another day's.
      return { key, previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
    },
    // ['workoutDay'] is a prefix of `key`, so this covers this hook's query and every other reader.
    onSettled: () => invalidateSessionReaders(qc),
  });

  // Not optimistic: the server refuses if the set number has been logged again since.
  const undoDelete = useMutation({
    mutationFn: ({ session, set }: { session: WorkoutSession; set: WorkoutSet }) => gymApi.undoDeleteSet(session, set),
    onSettled: () => invalidateSessionReaders(qc),
  });

  const deleteSet = useMutation({
    mutationFn: gymApi.deleteSet,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<{ session: WorkoutSession | null; sets: WorkoutSet[] }>(key);
      qc.setQueryData(key, {
        session: previous?.session ?? null,
        sets: (previous?.sets ?? []).filter((s) => s.id !== id),
      });
      return { key, previous };
    },
    onSuccess: (_d, id, { previous }) => {
      const set = previous?.sets.find((s) => s.id === id);
      const session = previous?.session;
      if (set && session) offerUndo(`Set ${set.set_number}`, () => undoDelete.mutate({ session, set }));
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(ctx.key, ctx.previous);
    },
    onSettled: () => invalidateSessionReaders(qc),
  });

  const { isPending, isError } = loadState(session);
  return {
    session: session.data?.session ?? null,
    sets: session.data?.sets ?? [],
    // isPending, not isLoading (CLAUDE.md): until sets are in, a guessed set number 1 overwrites set 1.
    isPending,
    // Failed with nothing to show is no better: `sets` is then [] as well.
    failed: isError && session.data === undefined,
    logSet,
    deleteSet,
  };
}
